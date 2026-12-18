<?php

use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Auth\RegisterController;
use App\Http\Controllers\Auth\ProfileController;
use App\Http\Controllers\Auth\AdminController;
use App\Http\Controllers\SitemapController;
use App\Http\Controllers\SitemapIndexController;
use App\Http\Controllers\SEOController;
use App\Http\Controllers\TafsirMaudhuiController;
use App\Http\Controllers\AsmaulHusnaController;
use App\Http\Controllers\HaditsController;
use App\Http\Controllers\NotificationController;
use Illuminate\Support\Facades\Route;

// SEO Routes
Route::get('/sitemap.xml', [SitemapController::class, 'index'])->name('sitemap');
Route::get('/robots.txt', [SitemapController::class, 'robots'])->name('robots');
Route::get('/ads.txt', function () {
    $path = public_path('ads.txt');
    if (file_exists($path)) {
        return response()->file($path, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }
    return response("google.com, pub-9994842285785390, DIRECT, f08c47fec0942fa0\n", 200, ['Content-Type' => 'text/plain; charset=UTF-8']);
})->name('ads.txt');

// IndexNow Verification Key Route (Bing, Yahoo, Yandex)
Route::get('/{key}.txt', function ($key) {
    $configuredKey = config('services.indexnow.key');
    if ($configuredKey && $key === $configuredKey) {
        return response($configuredKey, 200, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }
    abort(404);
})->where('key', '^[a-zA-Z0-9\-]{8,128}$');

// Advanced sitemap routes for better organization
Route::get('/sitemap-index.xml', [SitemapIndexController::class, 'index'])->name('sitemap.index');
Route::get('/sitemap-main.xml', [SitemapIndexController::class, 'mainSitemap'])->name('sitemap.main');
Route::get('/sitemap-juz.xml', [SitemapIndexController::class, 'juzSitemap'])->name('sitemap.juz');
Route::get('/sitemap-halaman.xml', [SitemapIndexController::class, 'halamanSitemap'])->name('sitemap.halaman');
Route::get('/sitemap-artikel.xml', [SitemapIndexController::class, 'artikelSitemap'])->name('sitemap.artikel');
Route::get('/sitemap-hadits.xml', [SitemapIndexController::class, 'haditsIndex'])->name('sitemap.hadits');
Route::get('/sitemap-hadits-main.xml', [SitemapIndexController::class, 'haditsMainSitemap'])->name('sitemap.hadits.main');
Route::get('/sitemap-hadits-topik.xml', [SitemapIndexController::class, 'haditsTopikSitemap'])->name('sitemap.hadits.topik');
Route::get('/sitemap-hadits-{kitab}.xml', [SitemapIndexController::class, 'haditsKitabSitemap'])
    ->where('kitab', '[a-zA-Z0-9_\-]+')
    ->name('sitemap.hadits.kitab');
Route::get('/sitemap-surahs-{group}.xml', [SitemapIndexController::class, 'surahGroupSitemap'])
    ->where('group', '[0-9]+')
    ->name('sitemap.surahs');

// CORS Proxy route for development environment only
if (app()->environment('local', 'development')) {
    // CORS Debug tool
    Route::get('/cors-debug', [App\Http\Controllers\CorsDebugController::class, 'index']);
    Route::post('/cors-debug/test', [App\Http\Controllers\CorsDebugController::class, 'testRequest']);
    
    // Form Enctype Debug Tool
    Route::get('/enctype-debug', [App\Http\Controllers\EnctypeDebugController::class, 'index']);
    Route::post('/api/enctype-test', [App\Http\Controllers\EnctypeDebugController::class, 'testSubmit']);
    
    Route::get('proxy-assets/{path}', function ($path) {
        // This route is handled by CorsProxyMiddleware
        // The middleware will intercept and proxy the request
        return response('Proxy endpoint', 200);
    })->where('path', '.*')->middleware('cors.proxy');

    // CORS Options route to handle preflight requests
    Route::options('proxy-assets/{path}', function () {
        return response('', 200)
            ->header('Access-Control-Allow-Origin', '*')
            ->header('Access-Control-Allow-Methods', 'GET, OPTIONS')
            ->header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    })->where('path', '.*');
}

// Indonesian language routes - POST routes only (GET routes handled by React SPA)
Route::post('/masuk', [LoginController::class, 'login'])->middleware('throttle:10,1');
Route::post('/daftar', [RegisterController::class, 'register'])->middleware('throttle:10,1');
Route::post('/auth/google/one-tap', [\App\Http\Controllers\Auth\GoogleAuthController::class, 'handleOneTap'])->middleware('throttle:10,1');

// Authentication routes - POST route only (GET route handled by React SPA)
Route::get('/login', function() {
    return redirect('/masuk', 301);
})->name('login');
Route::get('/profile', function() {
    return redirect('/profil', 301);
})->name('profile.redirect');
Route::post('/login', [LoginController::class, 'login'])->middleware('throttle:10,1');

// Admin routes
if (app()->environment(['local', 'development'])) {
    Route::get('/admin/session-check', function() {
        return response()->json([
            'session_id' => session()->getId(),
            'session_started' => session()->isStarted(),
            'csrf_token' => csrf_token(),
        ]);
    })->middleware(['auth:web,api', 'admin'])->name('admin.session-check');
}
Route::get('/admin/csrf-token', [AdminController::class, 'getCsrfToken'])->name('admin.csrf-token');
Route::post('/admin/send-otp', [AdminController::class, 'sendOtp'])->middleware('throttle:5,1')->name('admin.send-otp');
Route::post('/admin/login', [AdminController::class, 'login'])->middleware('throttle:5,1');
Route::post('/admin/logout', [AdminController::class, 'logout'])->name('admin.logout');

// API routes for Tafsir Maudhui (to be consumed by React, with HTTP cache)
Route::middleware(['api.cache:7d'])->group(function () {
    Route::get('/api/tafsir-maudhui', [TafsirMaudhuiController::class, 'api'])->name('tafsir-maudhui.api');
    Route::get('/api/tafsir-maudhui/search', [TafsirMaudhuiController::class, 'search'])->name('tafsir-maudhui.search');
    Route::get('/api/tafsir-maudhui/random', [TafsirMaudhuiController::class, 'random'])->name('tafsir-maudhui.random');
    Route::get('/api/tafsir-maudhui/{slug}', [TafsirMaudhuiController::class, 'show'])->name('tafsir-maudhui.show');
});
Route::middleware(['auth:web,api', 'admin'])->group(function () {
    Route::post('/api/tafsir-maudhui/clear-cache', [TafsirMaudhuiController::class, 'clearCache'])->name('tafsir-maudhui.clear-cache');
    Route::post('/api/asmaul-husna/clear-cache', [AsmaulHusnaController::class, 'clearCache'])->name('asmaul-husna.clear-cache');
    Route::post('/api/hadits/clear-cache', [HaditsController::class, 'clearCache'])->name('hadits.clear-cache');
});

// API routes for Asmaul Husna (to be consumed by React, with HTTP cache)
Route::middleware(['api.cache:30d'])->group(function () {
    Route::get('/api/asmaul-husna', [AsmaulHusnaController::class, 'api'])->name('asmaul-husna.api');
    Route::get('/api/asmaul-husna/search', [AsmaulHusnaController::class, 'search'])->name('asmaul-husna.search');
    Route::get('/api/asmaul-husna/{slug}', [AsmaulHusnaController::class, 'show'])->name('asmaul-husna.show');
});

// API routes for Hadits (to be consumed by React, with HTTP cache)
Route::middleware(['api.cache:30d'])->group(function () {
    Route::get('/api/hadits', [HaditsController::class, 'index'])->name('hadits.api');
    Route::get('/api/hadits/dropdown', [HaditsController::class, 'dropdown'])->name('hadits.dropdown');
});

Route::middleware(['api.cache:7d'])->group(function () {
    Route::get('/api/hadits/search', [HaditsController::class, 'search'])->name('hadits.search');
});

Route::middleware(['api.cache:1h'])->group(function () {
    Route::get('/api/hadits/random', [HaditsController::class, 'random'])->name('hadits.random');
});

Route::middleware(['api.cache:30d'])->group(function () {
    Route::get('/api/hadits/{kitab}/kategori', [HaditsController::class, 'categories'])->name('hadits.categories');
    Route::get('/api/hadits/{kitab}', [HaditsController::class, 'showKitab'])->name('hadits.kitab');
    Route::get('/api/hadits/{kitab}/{nomor}', [HaditsController::class, 'showHadits'])->whereNumber('nomor')->name('hadits.detail');
});

// API route for Website News & Notifications (Facebook-style)
Route::get('/api/notifications', [NotificationController::class, 'index'])->name('notifications.api');

// Visitor Statistics API Routes (admin only)
Route::prefix('api/visitor-stats')->middleware(['auth:web,api', 'admin'])->group(function () {
    Route::get('/', [App\Http\Controllers\VisitorStatsController::class, 'index'])->name('visitor-stats.index');
    Route::get('/realtime', [App\Http\Controllers\VisitorStatsController::class, 'realtime'])->name('visitor-stats.realtime');
    Route::get('/export', [App\Http\Controllers\VisitorStatsController::class, 'export'])->name('visitor-stats.export');
});

Route::middleware('auth')->group(function () {
    Route::post('/logout', [LoginController::class, 'logout'])->name('logout');
    
    // Profile
    Route::put('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::put('/profile/password', [ProfileController::class, 'updatePassword'])->name('profile.password');
    
    // Admin API routes (protected) - session-based or token auth
    Route::prefix('api/admin')->middleware(['auth:web,api', 'admin'])->group(function () {
        Route::get('/dashboard', [AdminController::class, 'dashboard'])->name('admin.api.dashboard');
        Route::get('/users', [AdminController::class, 'getUsers'])->name('admin.api.users');
        Route::get('/contacts', [AdminController::class, 'getContacts'])->name('admin.api.contacts');
        Route::get('/prayers', [AdminController::class, 'getPrayers'])->name('admin.api.prayers');
        
        // Contact management routes
        Route::post('/contacts/{contactId}/mark-read', [AdminController::class, 'markContactAsRead'])->name('admin.api.contacts.mark-read');
        Route::post('/contacts/{contactId}/reply', [AdminController::class, 'replyToContact'])->name('admin.api.contacts.reply');
        Route::get('/contacts/{contactId}/attachment', [AdminController::class, 'downloadContactAttachment'])->name('admin.api.contacts.attachment');

        // Article management routes - session-based (admin panel)
        Route::get('/articles', [\App\Http\Controllers\ArticleController::class, 'adminIndex'])->name('admin.api.articles.index');
        Route::get('/articles/{id}/edit', [\App\Http\Controllers\ArticleController::class, 'edit'])->name('admin.api.articles.edit');
        Route::post('/articles', [\App\Http\Controllers\ArticleController::class, 'store'])->name('admin.api.articles.store');
        Route::put('/articles/{id}', [\App\Http\Controllers\ArticleController::class, 'update'])->name('admin.api.articles.update');
        Route::delete('/articles/{id}', [\App\Http\Controllers\ArticleController::class, 'destroy'])->name('admin.api.articles.destroy');
        Route::post('/articles/upload-image', [\App\Http\Controllers\ArticleController::class, 'uploadImage'])->name('admin.api.articles.upload-image');
        Route::post('/articles/clear-cache', [\App\Http\Controllers\ArticleController::class, 'clearCache'])->name('admin.api.articles.clear-cache');

        // Tag management routes - session-based (admin panel)
        Route::get('/tags', [\App\Http\Controllers\TagController::class, 'adminIndex'])->name('admin.api.tags.index');
        Route::post('/tags', [\App\Http\Controllers\TagController::class, 'store'])->name('admin.api.tags.store');
        Route::put('/tags/{id}', [\App\Http\Controllers\TagController::class, 'update'])->name('admin.api.tags.update');
        Route::delete('/tags/{id}', [\App\Http\Controllers\TagController::class, 'destroy'])->name('admin.api.tags.destroy');

        // Article comments management routes - session-based (admin panel)
        Route::get('/article-comments', [\App\Http\Controllers\ArticleCommentController::class, 'adminIndex'])->name('admin.api.article-comments.index');
        Route::delete('/article-comments/{id}', [\App\Http\Controllers\ArticleCommentController::class, 'adminDestroy'])->name('admin.api.article-comments.destroy');
        Route::delete('/article-comments/article/{articleId}', [\App\Http\Controllers\ArticleCommentController::class, 'adminDestroyByArticle'])->name('admin.api.article-comments.destroy-by-article');

        // Website Notification management routes - session-based (admin panel)
        Route::get('/notifications', [\App\Http\Controllers\NotificationController::class, 'adminIndex'])->name('admin.api.notifications.index');
        Route::post('/notifications', [\App\Http\Controllers\NotificationController::class, 'store'])->name('admin.api.notifications.store');
        Route::put('/notifications/{id}', [\App\Http\Controllers\NotificationController::class, 'update'])->name('admin.api.notifications.update');
        Route::delete('/notifications/{id}', [\App\Http\Controllers\NotificationController::class, 'destroy'])->name('admin.api.notifications.destroy');
        Route::post('/notifications/{id}/toggle-active', [\App\Http\Controllers\NotificationController::class, 'toggleActive'])->name('admin.api.notifications.toggle-active');
    });
});

// Redis Test Route (only in development)
if (app()->environment(['local', 'development'])) {
    Route::get('/test-redis', function () {
        try {
            $results = [];
            
            // Test Redis connection
            $pong = \Illuminate\Support\Facades\Redis::ping();
            $results['connection'] = $pong === '+PONG' || $pong === 'PONG' ? 'Connected' : 'Failed';
            
            // Test basic operations
            $testKey = 'web_test_' . time();
            $testValue = 'Hello from IndoQuran Web Test!';
            
            \Illuminate\Support\Facades\Redis::set($testKey, $testValue);
            $getValue = \Illuminate\Support\Facades\Redis::get($testKey);
            $results['basic_ops'] = $getValue === $testValue ? 'Success' : 'Failed';
            
            // Test Laravel Cache
            $cacheKey = 'web_cache_test_' . time();
            $cacheValue = ['message' => 'Laravel Cache Test', 'timestamp' => now()];
            
            \Illuminate\Support\Facades\Cache::put($cacheKey, $cacheValue, 60);
            $cachedValue = \Illuminate\Support\Facades\Cache::get($cacheKey);
            $results['cache'] = $cachedValue && $cachedValue['message'] === 'Laravel Cache Test' ? 'Success' : 'Failed';
            
            // Get Redis info
            $info = \Illuminate\Support\Facades\Redis::info();
            $results['redis_version'] = $info['redis_version'] ?? 'Unknown';
            $results['used_memory'] = $info['used_memory_human'] ?? 'Unknown';
            
            // Cleanup
            \Illuminate\Support\Facades\Redis::del($testKey);
            \Illuminate\Support\Facades\Cache::forget($cacheKey);
            
            return response()->json([
                'status' => 'success',
                'message' => 'Redis tests completed',
                'socket_path' => config('database.redis.default.socket'),
                'cache_driver' => config('cache.default'),
                'results' => $results,
                'timestamp' => now()
            ]);
            
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => $e->getMessage(),
                'timestamp' => now()
            ], 500);
        }
    })->name('test.redis');
}

// AMP Routes
Route::get('/amp/surah/{number}', [App\Http\Controllers\AmpController::class, 'showSurah'])->name('amp.surah');

// React SPA routes with SEO optimization - serve the React app for any other routes, but don't catch /api or build routes
// This MUST be after all other specific routes to avoid conflicts
// Now /admin/* paths will be served by the React SPA, and /statistik added
Route::get('/{path?}', [SEOController::class, 'handleReactRoute'])->where('path', '^(?!api|build|assets|fonts|images|storage).*');
