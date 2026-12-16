/**
 * UN/LOCODE CSV Parser Utility
 * Parses UN/LOCODE format CSV files according to UN/EDIFACT standards
 */

export interface UnlocodeLocation {
  country_code: string;
  location_code: string;
  unlocode: string;
  location_name: string;
  location_name_clean: string;
  subdivision?: string;
  is_port: boolean;
  is_airport: boolean;
  is_rail: boolean;
  is_road: boolean;
  is_border: boolean;
  coordinates?: string;
  latitude?: number;
  longitude?: number;
  status?: string;
  location_type: string;
  is_active: boolean;
  line_number?: number;
}

export interface UnlocodeCountry {
  code: string;
  name: string;
}

export interface ParseResult {
  locations: UnlocodeLocation[];
  countries: UnlocodeCountry[];
  errors: ParseError[];
}

export interface ParseError {
  line: number;
  unlocode?: string;
  error: string;
  data?: string;
}

/**
 * Parse UNLOCODE coordinates from DDMMN DDDMME format to decimal degrees
 */
export function parseUnlocodeCoordinates(coordString: string): { lat: number | null; lon: number | null } {
  if (!coordString || coordString.trim() === '') {
    return { lat: null, lon: null };
  }

  // Format: "DDMMN DDDMME" or "DDMMS DDDMMW"
  const parts = coordString.trim().split(' ');
  if (parts.length !== 2) {
    return { lat: null, lon: null };
  }

  const parseDMS = (dms: string, isLongitude: boolean): number | null => {
    try {
      const degreeLength = isLongitude ? 3 : 2;
      const degrees = parseInt(dms.substring(0, degreeLength));
      const minutes = parseInt(dms.substring(degreeLength, degreeLength + 2));
      const direction = dms[dms.length - 1]!.toUpperCase();
      
      if (isNaN(degrees) || isNaN(minutes)) {
        return null;
      }
      
      let decimal = degrees + (minutes / 60);
      if (direction === 'S' || direction === 'W') {
        decimal = -decimal;
      }
      
      return decimal;
    } catch {
      return null;
    }
  };

  return {
    lat: parseDMS(parts[0]!, false),
    lon: parseDMS(parts[1]!, true)
  };
}

/**
 * Determine location type from UNLOCODE function codes
 * Function code positions:
 * 1: Port
 * 2: Rail terminal
 * 3: Road terminal
 * 4: Airport
 * 5: Postal exchange
 * 6: ICD/Multimodal
 * 7: Fixed transport
 * 8: Border crossing
 */
export function getLocationTypeFromFunctionCodes(functionCodes: string): string {
  if (!functionCodes || functionCodes === '') {
    return 'CITY';
  }

  // Check in priority order
  const hasFunction = (position: number): boolean => {
    const char = functionCodes[position - 1];
    return !!char && char !== '-' && char !== ' ';
  };

  if (hasFunction(1)) return 'PORT';
  if (hasFunction(4)) return 'AIRPORT';
  if (hasFunction(2)) return 'RAIL';
  if (functionCodes[7] === 'B') return 'BORDER';
  if (hasFunction(3)) return 'CITY';
  
  return 'CITY';
}

/**
 * Parse a single line of UNLOCODE CSV
 */
export function parseUnlocodeLine(line: string, lineNumber: number): {
  isCountryHeader: boolean;
  country?: UnlocodeCountry;
  location?: UnlocodeLocation;
  error?: string;
} {
  try {
    // Handle empty lines
    if (!line || line.trim() === '') {
      return { isCountryHeader: false };
    }

    // Split by comma but handle quoted fields properly
    // This regex handles fields that may contain commas within quotes
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    cols.push(current.trim()); // Add the last column
    
    // Clean up quotes from columns
    const cleanCols = cols.map(col => col.replace(/^"|"$/g, '').trim());
    
    // Check if this is a country header (column 3 is empty)
    if (!cleanCols[2] || cleanCols[2] === '') {
      if (cleanCols[3] && cleanCols[3].startsWith('.')) {
        return {
          isCountryHeader: true,
          country: {
            code: cleanCols[1]!,
            name: cleanCols[3]!.replace('.', '').trim()
          }
        };
      }
      return { isCountryHeader: true };
    }

    // Validate required fields for location
    if (!cleanCols[1] || !cleanCols[2]) {
      return {
        isCountryHeader: false,
        error: `Missing country or location code`
      };
    }

    // Parse location line
    const functionCodes = cleanCols[6] || '';
    const statusCode = cleanCols[7] || '';
    const coords = parseUnlocodeCoordinates(cleanCols[10] || '');
    
    // Determine if location is active based on status code
    const activeStatusCodes = ['AA', 'AC', 'AF', 'AI', 'AS', 'RL', 'RQ', 'RN', 'UR', 'RR'];
    const isActive = activeStatusCodes.includes(statusCode);
    
    return {
      isCountryHeader: false,
      location: {
        country_code: cleanCols[1],
        location_code: cleanCols[2],
        unlocode: cleanCols[1] + cleanCols[2],
        location_name: cleanCols[3] || '',
        location_name_clean: cleanCols[4] || cleanCols[3] || '',
        subdivision: cleanCols[5] || undefined,
        is_port: functionCodes[0] === '1',
        is_airport: functionCodes[3] === '4',
        is_rail: functionCodes[1] === '2',
        is_road: functionCodes[2] === '3',
        is_border: functionCodes[7] === 'B',
        coordinates: cleanCols[10] || undefined,
        latitude: coords.lat || undefined,
        longitude: coords.lon || undefined,
        status: statusCode,
        location_type: getLocationTypeFromFunctionCodes(functionCodes),
        is_active: isActive,
        line_number: lineNumber
      }
    };
  } catch (error) {
    return {
      isCountryHeader: false,
      error: `Parse error: ${error instanceof Error ? error.message : 'Unknown error'}`
    };
  }
}

/**
 * Parse entire UNLOCODE CSV content with progress callback
 */
export function parseUnlocodeCSV(
  csvContent: string,
  onProgress?: (progress: number, message: string) => void
): ParseResult {
  const lines = csvContent.split('\n');
  const countries: UnlocodeCountry[] = [];
  const locations: UnlocodeLocation[] = [];
  const errors: ParseError[] = [];
  const countrySet = new Set<string>();
  
  const totalLines = lines.length;
  let processedLines = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    processedLines++;
    
    // Update progress every 1000 lines
    if (onProgress && processedLines % 1000 === 0) {
      const progress = Math.round((processedLines / totalLines) * 100);
      onProgress(progress, `Parsing line ${processedLines} of ${totalLines}...`);
    }
    
    if (!line!.trim()) continue;

    const parsed = parseUnlocodeLine(line!, i + 1);
    
    if (parsed.error) {
      errors.push({
        line: i + 1,
        error: parsed.error,
        data: line!.substring(0, 100) // First 100 chars for debugging
      });
      continue;
    }
    
    if (parsed.isCountryHeader && parsed.country) {
      if (!countrySet.has(parsed.country.code)) {
        countries.push(parsed.country);
        countrySet.add(parsed.country.code);
      }
    } else if (!parsed.isCountryHeader && parsed.location) {
      locations.push(parsed.location);
    }
  }
  
  if (onProgress) {
    onProgress(100, `Parsing complete: ${locations.length} locations found`);
  }
  
  return { countries, locations, errors };
}

/**
 * Validate locations against existing country codes
 */
export function validateCountryCodes(
  locations: UnlocodeLocation[],
  existingCountryCodes: string[]
): {
  validLocations: UnlocodeLocation[];
  invalidLocations: UnlocodeLocation[];
  missingCountries: string[];
} {
  const existingSet = new Set(existingCountryCodes);
  const validLocations: UnlocodeLocation[] = [];
  const invalidLocations: UnlocodeLocation[] = [];
  const missingCountriesSet = new Set<string>();
  
  for (const location of locations) {
    if (existingSet.has(location.country_code)) {
      validLocations.push(location);
    } else {
      invalidLocations.push(location);
      missingCountriesSet.add(location.country_code);
    }
  }
  
  return {
    validLocations,
    invalidLocations,
    missingCountries: Array.from(missingCountriesSet).sort()
  };
}

/**
 * Validate if a file is in UNLOCODE format
 */
export function isUnlocodeFormat(firstFewLines: string[]): boolean {
  // Check for typical UNLOCODE patterns
  for (const line of firstFewLines.slice(0, 10)) {
    const cols = line.split(',');
    // UNLOCODE files have specific structure:
    // - Country headers have empty 3rd column and country name starting with '.'
    // - Location lines have country code in col 2, location code in col 3
    if (cols.length >= 11) {
      if ((cols[2] === '' && cols[3]?.includes('.')) || 
          (cols[1]?.length === 2 && cols[2]?.length === 3)) {
        return true;
      }
    }
  }
  return false;
}