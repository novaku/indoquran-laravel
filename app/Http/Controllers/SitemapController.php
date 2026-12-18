<?php

namespace App\Http\Controllers;

use App\Models\Surah;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class SitemapController extends Controller
{
    /**
     * Generate XML sitemap for the application
     * Optimized for IndoQuran with domain indoquran.web.id
     */
    public function index()
    {
        // Use production URL if in production, otherwise use configured URL
        $baseUrl = (app()->environment('production') && !app()->environment(['local', 'development', 'testing']))
            ? 'https://indoquran.web.id' 
            : config('app.url');
            
        $currentDate = now()->format('Y-m-d');
        
        // Get all surahs for dynamic URLs
        $surahs = Surah::select('number', 'total_ayahs', 'updated_at')->get();
        
        // Static pages with their priorities and change frequencies
        $staticPages = [
            [
                'url' => $baseUrl,
                'lastmod' => $currentDate,
                'changefreq' => 'daily',
                'priority' => '1.0'
            ],
            [
                'url' => $baseUrl . '/cari',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.85'
            ],
            [
                'url' => $baseUrl . '/surah',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.95'
            ],
            [
                'url' => $baseUrl . '/juz',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.8'
            ],
            [
                'url' => $baseUrl . '/halaman',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.75'
            ],
            [
                'url' => $baseUrl . '/halaman/205',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ],
            [
                'url' => $baseUrl . '/halaman/276',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ],
            [
                'url' => $baseUrl . '/halaman/390',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ],
            [
                'url' => $baseUrl . '/juz/15',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ],
            [
                'url' => $baseUrl . '/doa-bersama',
                'lastmod' => $currentDate,
                'changefreq' => 'daily',
                'priority' => '0.8'
            ],
            [
                'url' => $baseUrl . '/tafsir-maudhui',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.8'
            ],
            [
                'url' => $baseUrl . '/asmaul-husna',
                'lastmod' => $currentDate,
                'changefreq' => 'monthly',
                'priority' => '0.7'
            ],
            [
                'url' => $baseUrl . '/tentang',
                'lastmod' => $currentDate,
                'changefreq' => 'monthly',
                'priority' => '0.6'
            ],
            [
                'url' => $baseUrl . '/kontak',
                'lastmod' => $currentDate,
                'changefreq' => 'monthly',
                'priority' => '0.5'
            ],
            [
                'url' => $baseUrl . '/donasi',
                'lastmod' => $currentDate,
                'changefreq' => 'monthly',
                'priority' => '0.5'
            ],
            [
                'url' => $baseUrl . '/artikel',
                'lastmod' => $currentDate,
                'changefreq' => 'daily',
                'priority' => '0.85'
            ],
            [
                'url' => $baseUrl . '/kebijakan',
                'lastmod' => $currentDate,
                'changefreq' => 'yearly',
                'priority' => '0.3'
            ],
            [
                'url' => $baseUrl . '/syarat-ketentuan',
                'lastmod' => $currentDate,
                'changefreq' => 'yearly',
                'priority' => '0.3'
            ],

            [
                'url' => $baseUrl . '/riwayat-versi',
                'lastmod' => $currentDate,
                'changefreq' => 'monthly',
                'priority' => '0.4'
            ],
            [
                'url' => $baseUrl . '/daftar-lengkap',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ],
            [
                'url' => $baseUrl . '/hadits',
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ]
        ];
        
        // Dynamic surah pages
        $surahPages = $surahs->map(function ($surah) use ($baseUrl) {
            return [
                'url' => $baseUrl . '/surah/' . $surah->number,
                'lastmod' => $surah->updated_at ? $surah->updated_at->format('Y-m-d') : now()->format('Y-m-d'),
                'changefreq' => 'weekly',
                'priority' => '0.9'
            ];
        })->toArray();

        // Dynamic published article pages
        $articlePages = [];
        try {
            $articles = \App\Models\Article::published()->select('slug', 'updated_at')->get();
            $articlePages = $articles->map(function ($article) use ($baseUrl, $currentDate) {
                return [
                    'url' => $baseUrl . '/artikel/' . $article->slug,
                    'lastmod' => $article->updated_at ? $article->updated_at->format('Y-m-d') : $currentDate,
                    'changefreq' => 'weekly',
                    'priority' => '0.8'
                ];
            })->toArray();
        } catch (\Throwable $e) {
            // Ignore if table doesn't exist yet
        }
        
        // Add Juz pages
        $juzPages = [];
        for ($juz = 1; $juz <= 30; $juz++) {
            $juzPages[] = [
                'url' => $baseUrl . '/juz/' . $juz,
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.8'
            ];
        }
        
        // Add Halaman pages (604 pages in standard Mushaf)
        $halamanPages = [];
        for ($page = 1; $page <= 604; $page++) {
            $halamanPages[] = [
                'url' => $baseUrl . '/halaman/' . $page,
                'lastmod' => $currentDate,
                'changefreq' => 'weekly',
                'priority' => '0.7'
            ];
        }

        // Add Tafsir Maudhui topic pages
        $tafsirPages = [];
        try {
            $topics = \App\Models\TafsirMaudhuiTopic::active()->select('slug', 'updated_at')->get();
            $tafsirPages = $topics->map(function ($topic) use ($baseUrl, $currentDate) {
                return [
                    'url' => $baseUrl . '/tafsir-maudhui/' . $topic->slug,
                    'lastmod' => $topic->updated_at ? $topic->updated_at->format('Y-m-d') : $currentDate,
                    'changefreq' => 'monthly',
                    'priority' => '0.75'
                ];
            })->toArray();
        } catch (\Throwable $e) {
            // Ignore if table doesn't exist yet
        }
        
        // Add Hadits book overview pages
        $haditsPages = [];
        try {
            foreach (\App\Http\Controllers\HaditsController::getKitabCatalog() as $slug => $kitab) {
                $haditsPages[] = [
                    'url' => $baseUrl . '/hadits/' . $slug,
                    'lastmod' => $currentDate,
                    'changefreq' => 'monthly',
                    'priority' => '0.85'
                ];
            }
        } catch (\Throwable $e) {
            // Ignore if catalog not available
        }
        
        $allPages = array_merge($staticPages, $surahPages, $articlePages, $juzPages, $halamanPages, $tafsirPages, $haditsPages);
        
        // Generate XML
        $xml = $this->generateSitemapXml($allPages);
        
        return response($xml, 200, [
            'Content-Type' => 'application/xml',
            'Cache-Control' => 'public, max-age=86400', // Cache for 24 hours
        ]);
    }
    
    /**
     * Generate the XML structure for sitemap
     */
    private function generateSitemapXml(array $pages): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
        $xml .= '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
        
        foreach ($pages as $page) {
            $xml .= '  <url>' . "\n";
            $xml .= '    <loc>' . htmlspecialchars($page['url']) . '</loc>' . "\n";
            $xml .= '    <lastmod>' . $page['lastmod'] . '</lastmod>' . "\n";
            $xml .= '    <changefreq>' . $page['changefreq'] . '</changefreq>' . "\n";
            $xml .= '    <priority>' . $page['priority'] . '</priority>' . "\n";
            $xml .= '  </url>' . "\n";
        }
        
        $xml .= '</urlset>';
        
        return $xml;
    }
    
    /**
     * Build canonical robots.txt content shared by dynamic /robots.txt and static file generation
     */
    public static function buildRobotsTxt(string $baseUrl): string
    {
        $baseUrl = rtrim($baseUrl, '/');

        $robotsTxt = "User-agent: *\n";
        $robotsTxt .= "Allow: /\n\n";

        // Disallow private, auth, and legacy redirecting pages
        $robotsTxt .= "# Disallow private, account, and legacy redirect pages\n";
        $robotsTxt .= "Disallow: /auth/\n";
        $robotsTxt .= "Disallow: /profile\n";
        $robotsTxt .= "Disallow: /profil\n";
        $robotsTxt .= "Disallow: /bookmarks\n";
        $robotsTxt .= "Disallow: /bookmark\n";
        $robotsTxt .= "Disallow: /penanda\n";
        $robotsTxt .= "Disallow: /masuk\n";
        $robotsTxt .= "Disallow: /daftar\n";
        $robotsTxt .= "Disallow: /login\n";
        $robotsTxt .= "Disallow: /register\n";
        $robotsTxt .= "Disallow: /logout\n";
        $robotsTxt .= "Disallow: /reset-password\n";
        $robotsTxt .= "Disallow: /password/\n";
        $robotsTxt .= "Disallow: /api/\n";
        $robotsTxt .= "Disallow: /admin/\n";
        $robotsTxt .= "Disallow: /dashboard/\n";
        $robotsTxt .= "Disallow: /amp/\n\n";

        // Prevent crawling URLs with tracking parameters
        $robotsTxt .= "# Disallow URLs with tracking parameters to prevent redirect/duplicate issues\n";
        $robotsTxt .= "Disallow: /*?*utm_source=\n";
        $robotsTxt .= "Disallow: /*?*utm_medium=\n";
        $robotsTxt .= "Disallow: /*?*utm_campaign=\n";
        $robotsTxt .= "Disallow: /*?*utm_term=\n";
        $robotsTxt .= "Disallow: /*?*utm_content=\n";
        $robotsTxt .= "Disallow: /*?*fbclid=\n";
        $robotsTxt .= "Disallow: /*?*gclid=\n";
        $robotsTxt .= "Disallow: /*?*msclkid=\n";
        $robotsTxt .= "Disallow: /*?*ref=\n";
        $robotsTxt .= "Disallow: /*?*_ga=\n";
        $robotsTxt .= "Disallow: /*?*_gid=\n";
        $robotsTxt .= "Disallow: /*?*session=\n\n";

        // Disallow search, filter, and pagination parameters
        $robotsTxt .= "# Disallow search and filter URLs\n";
        $robotsTxt .= "Disallow: /search\n";
        $robotsTxt .= "Disallow: /search?\n";
        $robotsTxt .= "Disallow: /*?*tag=\n";
        $robotsTxt .= "Disallow: /*?*search=\n";
        $robotsTxt .= "Disallow: /*?*page=\n";
        $robotsTxt .= "Disallow: /*?*sort=\n";
        $robotsTxt .= "Disallow: /*?*filter=\n";
        $robotsTxt .= "Disallow: /artikel?*\n";
        $robotsTxt .= "Disallow: /*?preview=\n\n";

        // Allow high-value content for Indonesian Quran & Hadits searches
        $robotsTxt .= "# Allow important pages\n";
        $robotsTxt .= "Allow: /cari\n";
        $robotsTxt .= "Allow: /surah\n";
        $robotsTxt .= "Allow: /surah/\n";
        $robotsTxt .= "Allow: /daftar-lengkap\n";
        $robotsTxt .= "Allow: /juz\n";
        $robotsTxt .= "Allow: /juz/\n";
        $robotsTxt .= "Allow: /halaman\n";
        $robotsTxt .= "Allow: /halaman/\n";
        $robotsTxt .= "Allow: /artikel$\n";
        $robotsTxt .= "Allow: /artikel/\n";
        $robotsTxt .= "Allow: /asmaul-husna\n";
        $robotsTxt .= "Allow: /tafsir-maudhui\n";
        $robotsTxt .= "Allow: /doa-bersama\n";
        $robotsTxt .= "Allow: /tentang\n";
        $robotsTxt .= "Allow: /kontak\n";
        $robotsTxt .= "Allow: /donasi\n";
        $robotsTxt .= "Allow: /riwayat-versi\n";
        $robotsTxt .= "Allow: /kebijakan\n";
        $robotsTxt .= "Allow: /syarat-ketentuan\n";
        $robotsTxt .= "Allow: /hadits\n";
        $robotsTxt .= "Allow: /hadits/\n";
        $robotsTxt .= "Allow: /hadits/tentang/\n\n";

        // Crawl delay for respectful crawling (Bing/Yahoo/Yandex)
        $robotsTxt .= "# Crawl delay for respectful crawling\n";
        $robotsTxt .= "Crawl-delay: 1\n\n";

        // Sitemaps (single clean index + primary sitemaps)
        $robotsTxt .= "# Sitemaps\n";
        $robotsTxt .= "Sitemap: {$baseUrl}/sitemap-index.xml\n";
        $robotsTxt .= "Sitemap: {$baseUrl}/sitemap.xml\n\n";

        // Image crawler permissions (does not override User-agent: * for Googlebot web crawler)
        $robotsTxt .= "User-agent: Googlebot-Image\n";
        $robotsTxt .= "Allow: /images/\n";
        $robotsTxt .= "Allow: /storage/\n";
        $robotsTxt .= "Allow: /android-chrome-*.png\n";
        $robotsTxt .= "Allow: /apple-touch-icon.png\n";
        $robotsTxt .= "Allow: /favicon.ico\n\n";

        // Block aggressive SEO scraper bots to preserve server capacity
        $robotsTxt .= "# Block unwanted scraper bots to preserve crawl budget and server capacity\n";
        $robotsTxt .= "User-agent: AhrefsBot\n";
        $robotsTxt .= "Disallow: /\n\n";

        $robotsTxt .= "User-agent: MJ12bot\n";
        $robotsTxt .= "Disallow: /\n\n";

        $robotsTxt .= "User-agent: SemrushBot\n";
        $robotsTxt .= "Disallow: /\n";

        return $robotsTxt;
    }

    /**
     * Generate robots.txt optimized for Indonesian Quran search terms
     */
    public function robots()
    {
        $baseUrl = (app()->environment('production') && !app()->environment(['local', 'development', 'testing']))
            ? 'https://indoquran.web.id'
            : config('app.url');

        return response(self::buildRobotsTxt($baseUrl), 200, [
            'Content-Type' => 'text/plain',
            'Cache-Control' => 'public, max-age=86400', // Cache for 24 hours
        ]);
    }
}
