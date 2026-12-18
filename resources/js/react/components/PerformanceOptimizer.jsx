import { useEffect } from 'react';

/**
 * Component to optimize Core Web Vitals, specifically targeting CLS reduction
 */
const PerformanceOptimizer = () => {
    useEffect(() => {
        // Optimize Cumulative Layout Shift (CLS)
        const optimizeCLS = () => {
            // 1. Optimize font loading to prevent FOIT/FOUT
            const optimizeFonts = () => {
                if (document.fonts && document.fonts.ready) {
                    document.fonts.ready.then(() => {
                        document.documentElement.classList.add('fonts-loaded');
                    });
                }
            };

            // 2. Minimize DOM changes during initial load
            const optimizeInitialRender = () => {
                if ('requestIdleCallback' in window) {
                    requestIdleCallback(() => {
                        optimizeFonts();
                    });
                } else {
                    setTimeout(() => {
                        optimizeFonts();
                    }, 100);
                }
            };

            optimizeInitialRender();
        };

        // Optimize First Contentful Paint (FCP)
        const optimizeFCP = () => {
            // Critical CSS flag (preconnects are handled cleanly once in <head>)
            document.documentElement.classList.add('critical-css-loaded');
        };

        // Optimize Largest Contentful Paint (LCP)
        const optimizeLCP = () => {
            // Ensure above-the-fold images are eager
            const viewportImages = document.querySelectorAll('img');
            viewportImages.forEach(img => {
                if (img.getBoundingClientRect().top < window.innerHeight && img.loading === 'lazy') {
                    img.loading = 'eager';
                }
            });
        };

        // Execute optimizations
        optimizeCLS();
        optimizeFCP();
        
        // Delay LCP optimization to avoid blocking critical path
        setTimeout(optimizeLCP, 100);

        // Monitor and report Core Web Vitals (development only)
        // Using web-vitals library v4+ which includes INP
        // Reference: https://support.google.com/webmasters/answer/9205520
        if (process.env.NODE_ENV === 'development') {
            import('web-vitals').then(({ onCLS, onFCP, onLCP, onINP, onTTFB }) => {
                // Core Web Vitals: LCP, INP, CLS
                onLCP(console.log);  // Target: <=2.5s (good), <=4s (needs improvement)
                onINP(console.log);  // Target: <=200ms (good), <=500ms (needs improvement) - Replaces FID
                onCLS(console.log);  // Target: <=0.1 (good), <=0.25 (needs improvement)
                
                // Supporting metrics
                onFCP(console.log);  // First Contentful Paint
                onTTFB(console.log); // Time to First Byte
            }).catch(() => {
                // Fallback if web-vitals is not available
                console.log('Web Vitals monitoring not available - install web-vitals@4+');
            });
        }

        // Cleanup function
        return () => {
            // Remove event listeners if any were added
        };
    }, []);

    return null; // This component doesn't render anything
};

export default PerformanceOptimizer;
