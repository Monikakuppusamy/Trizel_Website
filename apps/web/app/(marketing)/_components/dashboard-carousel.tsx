'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';

interface DashboardCarouselProps {
  className?: string;
}

export function DashboardCarousel({ className = "" }: DashboardCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const dashboardImages = [
    {
      src: '/images/hero-image-trizel.png',
      alt: 'Trizel Dashboard - Hero Image',
      title: 'Trizel Dashboard',
      description: 'The Intelligent Logistics Framework for Modern Logistics Operations',
      features: [
       
      ],
      highlight: ''
    },
    {
      src: '/images/dashboard-1.png',
      alt: 'Trizel Dashboard - Analytics View',
      title: 'Analytics & Insights Dashboard',
      description: 'Comprehensive analytics and insights for your logistics operations',
      features: [
       
      ],
      highlight: ''
    },
    {
      src: '/images/dashboard-2.png',
      alt: 'Trizel Dashboard - Operations View',
      title: 'Operations Management Dashboard',
      description: 'Streamlined operations management and shipment tracking',
      features: [
       
      ],
      highlight: ''
    }
  ];

  const nextSlide = () => {
    setCurrentIndex((prevIndex) => 
      prevIndex === dashboardImages.length - 1 ? 0 : prevIndex + 1
    );
  };

  const prevSlide = () => {
    setCurrentIndex((prevIndex) => 
      prevIndex === 0 ? dashboardImages.length - 1 : prevIndex - 1
    );
  };

  const goToSlide = (index: number) => {
    setCurrentIndex(index);
  };

  // Auto-play functionality
  useEffect(() => {
    if (isAutoPlaying) {
      intervalRef.current = setInterval(() => {
        nextSlide();
      }, 5000); // Change slide every 5 seconds
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isAutoPlaying]);

  const handleMouseEnter = () => {
    setIsAutoPlaying(false);
  };

  const handleMouseLeave = () => {
    setIsAutoPlaying(true);
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      prevSlide();
    } else if (e.key === 'ArrowRight') {
      nextSlide();
    }
  };

  // Touch/swipe functionality
  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    
    const startX = touch.clientX;
    
    const handleTouchEnd = (e: TouchEvent) => {
      const touch = e.changedTouches[0];
      if (!touch) return;
      
      const endX = touch.clientX;
      const diff = startX - endX;
      
      if (Math.abs(diff) > 50) { // Minimum swipe distance
        if (diff > 0) {
          nextSlide(); // Swipe left - next slide
        } else {
          prevSlide(); // Swipe right - previous slide
        }
      }
      
      document.removeEventListener('touchend', handleTouchEnd);
    };
    
    document.addEventListener('touchend', handleTouchEnd);
  };

  return (
    <div 
      className={`relative ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="region"
      aria-label="Dashboard carousel"
    >
      {/* Main Image Container */}
      <div className="relative overflow-hidden rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800">
        <div 
          className="flex transition-transform duration-500 ease-in-out"
          style={{ transform: `translateX(-${currentIndex * 100}%)` }}
        >
          {dashboardImages.map((image, index) => (
            <div key={index} className="w-full flex-shrink-0 relative">
              <Image
                priority={index === 0}
                className="w-full h-auto"
                width={3558}
                height={2222}
                src={image.src}
                alt={image.alt}
              />
              
              {/* Enhanced Overlay with features */}
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-6">
                <div className="max-w-2xl">
                  {/* <div className="flex items-center gap-2 mb-3">
                    <div className="w-2 h-2 bg-primary rounded-full"></div>
                    <span className="text-primary text-sm font-medium">{image.highlight}</span>
                  </div> */}
                  
                  {/* <h3 className="text-white text-2xl font-bold mb-3">
                    {image.title}
                  </h3>
                  
                  <p className="text-white/90 text-base mb-4 leading-relaxed">
                    {image.description}
                  </p> */}
                  
                  {/* Feature highlights */}
                  {/* <div className="grid grid-cols-2 gap-2">
                    {image.features.map((feature, featureIndex) => (
                      <div key={featureIndex} className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 bg-white/60 rounded-full"></div>
                        <span className="text-white/80 text-sm">{feature}</span>
                      </div>
                    ))}
                  </div> */}
                </div>
              </div>
            </div>
          ))}
        </div>

      </div>

      {/* Enhanced Dots Indicator with Progress */}
      <div className="mt-6 space-y-4">
        {/* Progress Bar */}
        {/* <div className="w-full bg-gray-200 rounded-full h-1">
          <div 
            className="bg-primary h-1 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${((currentIndex + 1) / dashboardImages.length) * 100}%` }}
          />
        </div> */}
        
        {/* Dots */}
        <div className="flex justify-center space-x-3">
          {dashboardImages.map((_, index) => (
            <button
              key={index}
              className={`w-4 h-4 rounded-full transition-all duration-300 ${
                index === currentIndex
                  ? 'bg-primary scale-125 shadow-lg'
                  : 'bg-gray-300 hover:bg-gray-400 hover:scale-110'
              }`}
              onClick={() => goToSlide(index)}
              aria-label={`Go to slide ${index + 1}`}
            />
          ))}
        </div>
        
        {/* Slide Counter with Auto-play Indicator */}
        <div className="flex items-center justify-center gap-4">
          <span className="text-sm text-muted-foreground">
            {currentIndex + 1} of {dashboardImages.length}
          </span>
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${isAutoPlaying ? 'bg-green-500' : 'bg-gray-400'}`} />
            <span className="text-xs text-muted-foreground">
              {isAutoPlaying ? 'Auto-playing' : 'Paused'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
