<?php

namespace App\Console\Commands;

use App\Models\Article;
use App\Services\ArticleSitemapService;
use Illuminate\Console\Command;

class SyncArticleSitemap extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'sitemap:sync-artikel
                            {--production : Use production base URL (https://indoquran.web.id)}
                            {--base-url= : Override the base URL for generated sitemap entries}';

    /**
     * The console command description.
     */
    protected $description = 'Sync sitemap-artikel.xml with all active (published) articles';

    /**
     * Execute the console command.
     */
    public function handle(ArticleSitemapService $sitemapService): int
    {
        $baseUrl = $this->option('base-url')
            ?: ($this->option('production') ? 'https://indoquran.web.id' : null);

        $resolvedBaseUrl = $sitemapService->getBaseUrl($baseUrl);
        $this->info("Syncing sitemap-artikel.xml for {$resolvedBaseUrl}...");

        $updated = $sitemapService->updateSitemapFile($baseUrl);

        if (! $updated) {
            $this->error('Failed to update sitemap-artikel.xml. Check logs for details.');

            return self::FAILURE;
        }

        $activeCount = Article::published()->count();
        $this->info("Synced {$activeCount} active article(s) to ".public_path('sitemap-artikel.xml'));

        return self::SUCCESS;
    }
}
