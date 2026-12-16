// UNLOCODE to port information mapping
// Format: CC XXX where CC is country code and XXX is location code

export const UNLOCODE_PORTS: Record<string, { name: string; lat: number; lng: number; country: string; region: string }> = {
  // Singapore
  'SGSIN': { name: 'Singapore', lat: 1.3521, lng: 103.8198, country: 'Singapore', region: 'Asia Pacific' },
  
  // China
  'CNSHA': { name: 'Shanghai', lat: 31.2304, lng: 121.4737, country: 'China', region: 'Asia Pacific' },
  'CNHKG': { name: 'Hong Kong', lat: 22.3193, lng: 114.1694, country: 'China', region: 'Asia Pacific' },
  'CNSZX': { name: 'Shenzhen', lat: 22.5431, lng: 114.0579, country: 'China', region: 'Asia Pacific' },
  'CNNBO': { name: 'Ningbo', lat: 29.8683, lng: 121.5440, country: 'China', region: 'Asia Pacific' },
  'CNQIN': { name: 'Qingdao', lat: 36.0667, lng: 120.3833, country: 'China', region: 'Asia Pacific' },
  'CNTXG': { name: 'Tianjin', lat: 39.0842, lng: 117.2000, country: 'China', region: 'Asia Pacific' },
  'CNGZO': { name: 'Guangzhou', lat: 23.1291, lng: 113.2644, country: 'China', region: 'Asia Pacific' },
  'CNDLC': { name: 'Dalian', lat: 38.9140, lng: 121.6147, country: 'China', region: 'Asia Pacific' },
  'CNXMN': { name: 'Xiamen', lat: 24.4798, lng: 118.0894, country: 'China', region: 'Asia Pacific' },
  
  // South Korea
  'KRPUS': { name: 'Busan', lat: 35.1796, lng: 129.0756, country: 'South Korea', region: 'Asia Pacific' },
  'KRINC': { name: 'Incheon', lat: 37.4563, lng: 126.7052, country: 'South Korea', region: 'Asia Pacific' },
  
  // Japan
  'JPTYO': { name: 'Tokyo', lat: 35.6762, lng: 139.6503, country: 'Japan', region: 'Asia Pacific' },
  'JPYOK': { name: 'Yokohama', lat: 35.4437, lng: 139.6380, country: 'Japan', region: 'Asia Pacific' },
  'JPOSA': { name: 'Osaka', lat: 34.6937, lng: 135.5023, country: 'Japan', region: 'Asia Pacific' },
  'JPNGO': { name: 'Nagoya', lat: 35.1815, lng: 136.9066, country: 'Japan', region: 'Asia Pacific' },
  'JPKOB': { name: 'Kobe', lat: 34.6901, lng: 135.1955, country: 'Japan', region: 'Asia Pacific' },
  
  // Taiwan
  'TWKHH': { name: 'Kaohsiung', lat: 22.6273, lng: 120.3014, country: 'Taiwan', region: 'Asia Pacific' },
  'TWTPE': { name: 'Taipei', lat: 25.0330, lng: 121.5654, country: 'Taiwan', region: 'Asia Pacific' },
  
  // Australia
  'AUSYD': { name: 'Sydney', lat: -33.8688, lng: 151.2093, country: 'Australia', region: 'Asia Pacific' },
  'AUMEL': { name: 'Melbourne', lat: -37.8136, lng: 144.9631, country: 'Australia', region: 'Asia Pacific' },
  'AUBNE': { name: 'Brisbane', lat: -27.4698, lng: 153.0251, country: 'Australia', region: 'Asia Pacific' },
  'AUPER': { name: 'Perth', lat: -31.9505, lng: 115.8605, country: 'Australia', region: 'Asia Pacific' },
  'AUADL': { name: 'Adelaide', lat: -34.9285, lng: 138.6007, country: 'Australia', region: 'Asia Pacific' },
  
  // New Zealand
  'NZAKL': { name: 'Auckland', lat: -36.8485, lng: 174.7633, country: 'New Zealand', region: 'Asia Pacific' },
  'NZWLG': { name: 'Wellington', lat: -41.2865, lng: 174.7762, country: 'New Zealand', region: 'Asia Pacific' },
  'NZCHC': { name: 'Christchurch', lat: -43.5321, lng: 172.6362, country: 'New Zealand', region: 'Asia Pacific' },
  
  // India
  'INNSA': { name: 'Mumbai (JNPT)', lat: 19.0760, lng: 72.8777, country: 'India', region: 'Asia Pacific' },
  'INMAA': { name: 'Chennai', lat: 13.0827, lng: 80.2707, country: 'India', region: 'Asia Pacific' },
  'INCCU': { name: 'Kolkata', lat: 22.5726, lng: 88.3639, country: 'India', region: 'Asia Pacific' },
  'INDEL': { name: 'Delhi', lat: 28.7041, lng: 77.1025, country: 'India', region: 'Asia Pacific' },
  'INCOK': { name: 'Cochin', lat: 9.9312, lng: 76.2673, country: 'India', region: 'Asia Pacific' },
  
  // Thailand
  'THBKK': { name: 'Bangkok', lat: 13.7563, lng: 100.5018, country: 'Thailand', region: 'Asia Pacific' },
  'THLCH': { name: 'Laem Chabang', lat: 13.0827, lng: 100.8782, country: 'Thailand', region: 'Asia Pacific' },
  
  // Malaysia
  'MYKUL': { name: 'Kuala Lumpur', lat: 3.1390, lng: 101.6869, country: 'Malaysia', region: 'Asia Pacific' },
  'MYPKG': { name: 'Port Klang', lat: 3.0000, lng: 101.4000, country: 'Malaysia', region: 'Asia Pacific' },
  'MYPEN': { name: 'Penang', lat: 5.4164, lng: 100.3327, country: 'Malaysia', region: 'Asia Pacific' },
  'MYTPP': { name: 'Tanjung Pelepas', lat: 1.3667, lng: 103.5500, country: 'Malaysia', region: 'Asia Pacific' },
  
  // Indonesia
  'IDJKT': { name: 'Jakarta', lat: -6.2088, lng: 106.8456, country: 'Indonesia', region: 'Asia Pacific' },
  'IDSUB': { name: 'Surabaya', lat: -7.2575, lng: 112.7521, country: 'Indonesia', region: 'Asia Pacific' },
  
  // Philippines
  'PHMNL': { name: 'Manila', lat: 14.5995, lng: 120.9842, country: 'Philippines', region: 'Asia Pacific' },
  
  // Vietnam
  'VNSGN': { name: 'Ho Chi Minh City', lat: 10.8231, lng: 106.6297, country: 'Vietnam', region: 'Asia Pacific' },
  'VNHPH': { name: 'Haiphong', lat: 20.8449, lng: 106.6881, country: 'Vietnam', region: 'Asia Pacific' },
  
  // Europe
  'NLRTM': { name: 'Rotterdam', lat: 51.9244, lng: 4.4777, country: 'Netherlands', region: 'Europe' },
  'DEHAM': { name: 'Hamburg', lat: 53.5511, lng: 9.9937, country: 'Germany', region: 'Europe' },
  'BEANR': { name: 'Antwerp', lat: 51.2194, lng: 4.4025, country: 'Belgium', region: 'Europe' },
  'GBLON': { name: 'London', lat: 51.5074, lng: -0.1278, country: 'United Kingdom', region: 'Europe' },
  'GBSOU': { name: 'Southampton', lat: 50.9097, lng: -1.4044, country: 'United Kingdom', region: 'Europe' },
  'GBLGP': { name: 'London Gateway', lat: 51.5000, lng: 0.3667, country: 'United Kingdom', region: 'Europe' },
  'GBFXT': { name: 'Felixstowe', lat: 51.9500, lng: 1.3167, country: 'United Kingdom', region: 'Europe' },
  'ESBAR': { name: 'Barcelona', lat: 41.3851, lng: 2.1734, country: 'Spain', region: 'Europe' },
  'ESVAL': { name: 'Valencia', lat: 39.4699, lng: -0.3763, country: 'Spain', region: 'Europe' },
  'ESALG': { name: 'Algeciras', lat: 36.1408, lng: -5.4540, country: 'Spain', region: 'Europe' },
  'FRLEH': { name: 'Le Havre', lat: 49.4944, lng: 0.1079, country: 'France', region: 'Europe' },
  'FRFOS': { name: 'Marseille-Fos', lat: 43.2965, lng: 5.3698, country: 'France', region: 'Europe' },
  'ITGOA': { name: 'Genoa', lat: 44.4056, lng: 8.9463, country: 'Italy', region: 'Europe' },
  'ITNAP': { name: 'Naples', lat: 40.8518, lng: 14.2681, country: 'Italy', region: 'Europe' },
  'ITVCE': { name: 'Venice', lat: 45.4408, lng: 12.3155, country: 'Italy', region: 'Europe' },
  'ITLIV': { name: 'Livorno', lat: 43.5485, lng: 10.3106, country: 'Italy', region: 'Europe' },
  'GRGPA': { name: 'Piraeus', lat: 37.9475, lng: 23.6470, country: 'Greece', region: 'Europe' },
  'DEBRV': { name: 'Bremerhaven', lat: 53.5396, lng: 8.5809, country: 'Germany', region: 'Europe' },
  'PLGDN': { name: 'Gdansk', lat: 54.3520, lng: 18.6466, country: 'Poland', region: 'Europe' },
  'PLGDY': { name: 'Gdynia', lat: 54.5189, lng: 18.5305, country: 'Poland', region: 'Europe' },
  
  // North America
  'USLAX': { name: 'Los Angeles', lat: 34.0522, lng: -118.2437, country: 'USA', region: 'North America' },
  'USLGB': { name: 'Long Beach', lat: 33.7701, lng: -118.1937, country: 'USA', region: 'North America' },
  'USNYC': { name: 'New York/New Jersey', lat: 40.7128, lng: -74.0060, country: 'USA', region: 'North America' },
  'USHOU': { name: 'Houston', lat: 29.7604, lng: -95.3698, country: 'USA', region: 'North America' },
  'USSAV': { name: 'Savannah', lat: 32.0809, lng: -81.0912, country: 'USA', region: 'North America' },
  'USORF': { name: 'Norfolk', lat: 36.8508, lng: -76.2859, country: 'USA', region: 'North America' },
  'USOAK': { name: 'Oakland', lat: 37.8044, lng: -122.2712, country: 'USA', region: 'North America' },
  'USSEA': { name: 'Seattle', lat: 47.6062, lng: -122.3321, country: 'USA', region: 'North America' },
  'USTAC': { name: 'Tacoma', lat: 47.2529, lng: -122.4443, country: 'USA', region: 'North America' },
  'USMIA': { name: 'Miami', lat: 25.7617, lng: -80.1918, country: 'USA', region: 'North America' },
  'CAVAN': { name: 'Vancouver', lat: 49.2827, lng: -123.1207, country: 'Canada', region: 'North America' },
  'CAMTR': { name: 'Montreal', lat: 45.5017, lng: -73.5673, country: 'Canada', region: 'North America' },
  'CAHAL': { name: 'Halifax', lat: 44.6488, lng: -63.5752, country: 'Canada', region: 'North America' },
  
  // Middle East
  'AEDXB': { name: 'Dubai (Jebel Ali)', lat: 25.2048, lng: 55.2708, country: 'UAE', region: 'Middle East' },
  'AEAUH': { name: 'Abu Dhabi', lat: 24.4539, lng: 54.3773, country: 'UAE', region: 'Middle East' },
  'AESHJ': { name: 'Sharjah', lat: 25.3463, lng: 55.4209, country: 'UAE', region: 'Middle East' },
  'SAJED': { name: 'Jeddah', lat: 21.4858, lng: 39.1925, country: 'Saudi Arabia', region: 'Middle East' },
  'SADMM': { name: 'Dammam', lat: 26.4207, lng: 50.0888, country: 'Saudi Arabia', region: 'Middle East' },
  'OMKHA': { name: 'Khor Fakkan', lat: 25.3390, lng: 56.3548, country: 'Oman', region: 'Middle East' },
  'OMSLL': { name: 'Salalah', lat: 16.9422, lng: 54.0089, country: 'Oman', region: 'Middle East' },
  'QAHAL': { name: 'Hamad Port', lat: 25.0000, lng: 51.6333, country: 'Qatar', region: 'Middle East' },
  'KWKWI': { name: 'Kuwait', lat: 29.3759, lng: 47.9774, country: 'Kuwait', region: 'Middle East' },
  'BHBAH': { name: 'Bahrain', lat: 26.2285, lng: 50.5860, country: 'Bahrain', region: 'Middle East' },
  
  // South America
  'BRSSZ': { name: 'Santos', lat: -23.9608, lng: -46.3336, country: 'Brazil', region: 'South America' },
  'BRITJ': { name: 'Itajaí', lat: -26.9078, lng: -48.6619, country: 'Brazil', region: 'South America' },
  'BRRIO': { name: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729, country: 'Brazil', region: 'South America' },
  'BRPNG': { name: 'Paranaguá', lat: -25.5200, lng: -48.5100, country: 'Brazil', region: 'South America' },
  'ARBUE': { name: 'Buenos Aires', lat: -34.6037, lng: -58.3816, country: 'Argentina', region: 'South America' },
  'CLVAP': { name: 'Valparaíso', lat: -33.0458, lng: -71.6197, country: 'Chile', region: 'South America' },
  'CLSAI': { name: 'San Antonio', lat: -33.5936, lng: -71.6074, country: 'Chile', region: 'South America' },
  'COBUN': { name: 'Buenaventura', lat: 3.8801, lng: -77.0312, country: 'Colombia', region: 'South America' },
  'COCTG': { name: 'Cartagena', lat: 10.3910, lng: -75.4794, country: 'Colombia', region: 'South America' },
  'PECLL': { name: 'Callao', lat: -12.0464, lng: -77.0428, country: 'Peru', region: 'South America' },
  'UYMVD': { name: 'Montevideo', lat: -34.9011, lng: -56.1645, country: 'Uruguay', region: 'South America' },
  
  // Africa
  'ZADUR': { name: 'Durban', lat: -29.8587, lng: 31.0218, country: 'South Africa', region: 'Africa' },
  'ZACPT': { name: 'Cape Town', lat: -33.9249, lng: 18.4241, country: 'South Africa', region: 'Africa' },
  'ZAPLZ': { name: 'Port Elizabeth', lat: -33.9608, lng: 25.6022, country: 'South Africa', region: 'Africa' },
  'EGALY': { name: 'Alexandria', lat: 31.2001, lng: 29.9187, country: 'Egypt', region: 'Africa' },
  'EGSUZ': { name: 'Suez', lat: 29.9668, lng: 32.5498, country: 'Egypt', region: 'Africa' },
  'EGPSD': { name: 'Port Said', lat: 31.2653, lng: 32.3019, country: 'Egypt', region: 'Africa' },
  'MACAS': { name: 'Casablanca', lat: 33.5731, lng: -7.5898, country: 'Morocco', region: 'Africa' },
  'NGLOS': { name: 'Lagos', lat: 6.5244, lng: 3.3792, country: 'Nigeria', region: 'Africa' },
  'KEMBA': { name: 'Mombasa', lat: -4.0435, lng: 39.6682, country: 'Kenya', region: 'Africa' },
  'GHTEM': { name: 'Tema', lat: 5.6037, lng: -0.0147, country: 'Ghana', region: 'Africa' },
  'CIABJ': { name: 'Abidjan', lat: 5.3600, lng: -4.0083, country: 'Ivory Coast', region: 'Africa' },
  'SNDKR': { name: 'Dakar', lat: 14.6928, lng: -17.4467, country: 'Senegal', region: 'Africa' },
  'TNTUN': { name: 'Tunis', lat: 36.8065, lng: 10.1815, country: 'Tunisia', region: 'Africa' },
  'DZDZA': { name: 'Algiers', lat: 36.7372, lng: 3.0869, country: 'Algeria', region: 'Africa' },
  'AOLAD': { name: 'Luanda', lat: -8.8399, lng: 13.2894, country: 'Angola', region: 'Africa' },
  'TZDOD': { name: 'Dar es Salaam', lat: -6.7924, lng: 39.2083, country: 'Tanzania', region: 'Africa' },
};

// Helper function to get port info from UNLOCODE
export function getPortFromUnlocode(unlocode: string): { name: string; lat: number; lng: number; country: string; region: string } | null {
  const upperCode = unlocode.toUpperCase();
  return UNLOCODE_PORTS[upperCode] || null;
}

// Helper function to get display name from UNLOCODE
export function getPortDisplayName(unlocode: string): string {
  const port = getPortFromUnlocode(unlocode);
  return port ? `${port.name}, ${port.country}` : unlocode;
}

// Helper function to group ports by region
export function groupPortsByRegion(unlocodes: string[]): Record<string, Array<{ code: string; name: string; country: string }>> {
  const grouped: Record<string, Array<{ code: string; name: string; country: string }>> = {};
  
  unlocodes.forEach(code => {
    const port = getPortFromUnlocode(code);
    if (port) {
      if (!grouped[port.region]) {
        grouped[port.region] = [];
      }
      grouped[port.region]!.push({
        code,
        name: port.name,
        country: port.country,
      });
    }
  });
  
  return grouped;
}