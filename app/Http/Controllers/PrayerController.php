<?php

namespace App\Http\Controllers;

use App\Models\Prayer;
use App\Models\PrayerAmin;
use App\Models\PrayerComment;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;

class PrayerController extends Controller
{
    /**
     * Get authenticated real user ID from session or JWT Bearer token.
     * Excludes the shared guest account (guest@indoquran.web.id).
     */
    private function getAuthenticatedUserId(Request $request): ?int
    {
        $user = Auth::user();
        if ($user && $user->email !== 'guest@indoquran.web.id') {
            return $user->id;
        }

        try {
            $apiUser = auth('api')->user();
            if ($apiUser && $apiUser->email !== 'guest@indoquran.web.id') {
                return $apiUser->id;
            }
        } catch (\Throwable $e) {
            // Invalid or missing JWT token
        }

        return null;
    }

    /**
     * Strip PII from a serialized comment array (especially when anonymous).
     */
    private function sanitizeCommentArray(array $comment): array
    {
        if (!empty($comment['is_anonymous'])) {
            unset($comment['user'], $comment['user_id']);
        } elseif (isset($comment['user']) && is_array($comment['user'])) {
            $comment['user'] = [
                'id' => $comment['user']['id'] ?? null,
                'name' => $comment['user']['name'] ?? 'Pengguna',
            ];
        }
        return $comment;
    }

    /**
     * Strip PII from a serialized prayer array (especially when anonymous).
     */
    private function sanitizePrayerArray(array $prayer): array
    {
        if (!empty($prayer['is_anonymous'])) {
            unset($prayer['user'], $prayer['user_id']);
        } elseif (isset($prayer['user']) && is_array($prayer['user'])) {
            $prayer['user'] = [
                'id' => $prayer['user']['id'] ?? null,
                'name' => $prayer['user']['name'] ?? 'Pengguna',
            ];
        }

        if (isset($prayer['comments']) && is_array($prayer['comments'])) {
            $prayer['comments'] = array_map([$this, 'sanitizeCommentArray'], $prayer['comments']);
        }

        if (isset($prayer['amins']) && is_array($prayer['amins'])) {
            $prayer['amins'] = array_map(function ($amin) {
                if (is_array($amin)) {
                    unset($amin['ip_address'], $amin['visitor_id']);
                    if (isset($amin['user']) && is_array($amin['user'])) {
                        $amin['user'] = [
                            'id' => $amin['user']['id'] ?? null,
                            'name' => $amin['user']['name'] ?? 'Pengguna',
                        ];
                    }
                }
                return $amin;
            }, $prayer['amins']);
        }

        return $prayer;
    }

    /**
     * Display a listing of prayers
     */
    public function index(Request $request): JsonResponse
    {
        $query = Prayer::with(['user:id,name', 'amins:id,prayer_id,user_id', 'comments.user:id,name'])
            ->withCount(['amins', 'comments']);

        // Filter by category if provided
        if ($request->has('category') && $request->category !== 'all') {
            $query->where('category', $request->category);
        }

        // Search functionality
        if ($request->has('search') && !empty($request->search)) {
            $searchTerm = $request->search;
            $query->where(function ($q) use ($searchTerm) {
                $q->where('title', 'LIKE', "%{$searchTerm}%")
                  ->orWhere('content', 'LIKE', "%{$searchTerm}%");
            });
        }

        // Sort prayers
        $sortBy = $request->get('sort', 'latest');
        switch ($sortBy) {
            case 'popular':
                $query->orderBy('amin_count', 'desc')
                      ->orderBy('created_at', 'desc');
                break;
            case 'featured':
                $query->orderBy('is_featured', 'desc')
                      ->orderBy('created_at', 'desc');
                break;
            case 'oldest':
                $query->orderBy('created_at', 'asc');
                break;
            default: // latest
                $query->orderBy('created_at', 'desc');
                break;
        }

        $prayers = $query->paginate(10);

        // Add user's or guest's amin status for each prayer
        $userId = $this->getAuthenticatedUserId($request);
        $ip = $request->ip();
        $visitorId = $request->header('X-Visitor-Id') ?: hash('sha256', $ip . '|' . ($request->userAgent() ?? ''));

        $prayersArray = $prayers->toArray();
        foreach ($prayersArray['data'] as &$prayer) {
            $prayerModel = Prayer::find($prayer['id']);
            $prayer['user_has_amin'] = $userId 
                ? $prayerModel->hasAminFromUser($userId) 
                : $prayerModel->hasAminFromGuest($visitorId, $ip);
            $prayer = $this->sanitizePrayerArray($prayer);
        }

        return response()->json([
            'success' => true,
            'data' => $prayersArray,
            'message' => 'Doa berhasil dimuat'
        ]);
    }

    /**
     * Store a new prayer (authenticated or guest as Hamba Allah)
     */
    public function store(Request $request): JsonResponse
    {
        $userId = $this->getAuthenticatedUserId($request);

        $request->validate([
            'title' => 'required|string|max:255',
            'content' => 'required|string|max:2000',
            'category' => 'required|string|in:umum,kesehatan,keluarga,pekerjaan,pendidikan,keuangan,perjalanan,lainnya',
            'is_anonymous' => 'boolean'
        ]);

        // If not logged in, user_id is null and prayer is strictly anonymous (Hamba Allah)
        $isAnonymous = $userId ? $request->boolean('is_anonymous', false) : true;

        $prayer = Prayer::create([
            'user_id' => $userId,
            'title' => $request->input('title'),
            'content' => $request->input('content'),
            'category' => $request->input('category'),
            'is_anonymous' => $isAnonymous
        ]);

        $prayer->load(['user:id,name', 'amins:id,prayer_id,user_id', 'comments.user:id,name']);

        // Set user_has_amin (will be false for newly created prayer)
        $prayer->user_has_amin = false;

        try {
            app(\App\Services\AdminDashboardCacheService::class)->clearPrayers();
        } catch (\Throwable $e) {}

        return response()->json([
            'success' => true,
            'data' => $this->sanitizePrayerArray($prayer->toArray()),
            'message' => $userId ? 'Doa berhasil dikirim ke komunitas' : 'Doa berhasil dikirim ke komunitas sebagai Hamba Allah'
        ], 201);
    }

    /**
     * Display the specified prayer
     */
    public function show(Request $request, Prayer $prayer): JsonResponse
    {
        $prayer->load(['user:id,name', 'amins:id,prayer_id,user_id', 'amins.user:id,name', 'comments.user:id,name']);
        $prayer->loadCount(['amins', 'comments']);

        // Add user's or guest's amin status
        $userId = $this->getAuthenticatedUserId($request);
        $ip = $request->ip();
        $visitorId = $request->header('X-Visitor-Id') ?: hash('sha256', $ip . '|' . ($request->userAgent() ?? ''));

        $prayerArray = $this->sanitizePrayerArray($prayer->toArray());
        $prayerArray['user_has_amin'] = $userId 
            ? $prayer->hasAminFromUser($userId) 
            : $prayer->hasAminFromGuest($visitorId, $ip);

        return response()->json([
            'success' => true,
            'data' => $prayerArray,
            'message' => 'Doa berhasil dimuat'
        ]);
    }

    /**
     * Update the specified prayer
     */
    public function update(Request $request, Prayer $prayer): JsonResponse
    {
        $userId = $this->getAuthenticatedUserId($request);
        // Only allow the real authenticated author to update their prayer
        if (!$userId || $prayer->user_id !== $userId) {
            return response()->json([
                'success' => false,
                'message' => 'Tidak diizinkan mengubah doa ini'
            ], 403);
        }

        $request->validate([
            'title' => 'sometimes|required|string|max:255',
            'content' => 'sometimes|required|string|max:2000',
            'category' => 'sometimes|required|string|in:umum,kesehatan,keluarga,pekerjaan,pendidikan,keuangan,perjalanan,lainnya',
            'is_anonymous' => 'sometimes|boolean'
        ]);

        $prayer->update($request->only(['title', 'content', 'category', 'is_anonymous']));
        $prayer->load(['user:id,name', 'amins:id,prayer_id,user_id', 'comments.user:id,name']);

        // Add user's amin status
        $prayerArray = $this->sanitizePrayerArray($prayer->toArray());
        $prayerArray['user_has_amin'] = $prayer->hasAminFromUser($userId);

        return response()->json([
            'success' => true,
            'data' => $prayerArray,
            'message' => 'Doa berhasil diperbarui'
        ]);
    }

    /**
     * Remove the specified prayer
     */
    public function destroy(Request $request, Prayer $prayer): JsonResponse
    {
        $userId = $this->getAuthenticatedUserId($request);
        // Only allow the real authenticated author to delete their prayer
        if (!$userId || $prayer->user_id !== $userId) {
            return response()->json([
                'success' => false,
                'message' => 'Tidak diizinkan menghapus doa ini'
            ], 403);
        }

        $prayer->delete();

        return response()->json([
            'success' => true,
            'message' => 'Doa berhasil dihapus'
        ]);
    }

    /**
     * Toggle amin for a prayer (authenticated user or guest as Hamba Allah)
     */
    public function toggleAmin(Request $request, Prayer $prayer): JsonResponse
    {
        $userId = $this->getAuthenticatedUserId($request);
        $ip = $request->ip();
        $visitorId = $request->header('X-Visitor-Id') ?: hash('sha256', $ip . '|' . ($request->userAgent() ?? ''));
        
        DB::beginTransaction();
        try {
            if ($userId) {
                $existingAmin = PrayerAmin::where('user_id', $userId)
                    ->where('prayer_id', $prayer->id)
                    ->first();
            } else {
                $existingAmin = PrayerAmin::where('prayer_id', $prayer->id)
                    ->whereNull('user_id')
                    ->where(function ($query) use ($visitorId, $ip) {
                        if ($visitorId) {
                            $query->where('visitor_id', $visitorId);
                        }
                        if ($ip) {
                            $query->orWhere('ip_address', $ip);
                        }
                    })
                    ->first();
            }

            if ($existingAmin) {
                // Remove amin
                $existingAmin->delete();
                $prayer->decrement('amin_count');
                $hasAmin = false;
                $message = 'Amin berhasil dibatalkan';
            } else {
                // Add amin
                PrayerAmin::create([
                    'user_id' => $userId,
                    'prayer_id' => $prayer->id,
                    'ip_address' => $ip,
                    'visitor_id' => $visitorId
                ]);
                $prayer->increment('amin_count');
                $hasAmin = true;
                $message = $userId ? 'Amin berhasil ditambahkan' : 'Amin berhasil ditambahkan (Hamba Allah)';
            }

            DB::commit();

            return response()->json([
                'success' => true,
                'data' => [
                    'user_has_amin' => $hasAmin,
                    'amin_count' => max(0, (int) $prayer->fresh()->amin_count)
                ],
                'message' => $message
            ]);
        } catch (\Exception $e) {
            DB::rollback();
            return response()->json([
                'success' => false,
                'message' => 'Gagal mengubah status amin'
            ], 500);
        }
    }

    /**
     * Add a comment to a prayer (authenticated user or guest as Hamba Allah)
     */
    public function addComment(Request $request, Prayer $prayer): JsonResponse
    {
        $request->validate([
            'content' => 'required|string|max:1000',
            'is_anonymous' => 'boolean'
        ]);

        $userId = $this->getAuthenticatedUserId($request);
        $isAnonymous = $userId ? $request->boolean('is_anonymous', false) : true;

        DB::beginTransaction();
        try {
            $comment = PrayerComment::create([
                'user_id' => $userId,
                'prayer_id' => $prayer->id,
                'content' => $request->input('content'),
                'is_anonymous' => $isAnonymous
            ]);

            $prayer->increment('comment_count');
            $comment->load('user:id,name');

            DB::commit();

            return response()->json([
                'success' => true,
                'data' => $this->sanitizeCommentArray($comment->toArray()),
                'message' => $userId ? 'Komentar berhasil ditambahkan' : 'Komentar berhasil dikirim sebagai Hamba Allah'
            ], 201);
        } catch (\Exception $e) {
            DB::rollback();
            return response()->json([
                'success' => false,
                'message' => 'Gagal menambahkan komentar'
            ], 500);
        }
    }

    /**
     * Get comments for a prayer
     */
    public function getComments(Prayer $prayer): JsonResponse
    {
        $comments = $prayer->comments()
            ->with('user:id,name')
            ->orderBy('created_at', 'asc')
            ->get()
            ->map(fn ($comment) => $this->sanitizeCommentArray($comment->toArray()));

        return response()->json([
            'success' => true,
            'data' => $comments,
            'message' => 'Komentar berhasil dimuat'
        ]);
    }

    /**
     * Delete a comment
     */
    public function deleteComment(Request $request, PrayerComment $comment): JsonResponse
    {
        $userId = $this->getAuthenticatedUserId($request);
        // Only allow the real authenticated author to delete their comment
        if (!$userId || $comment->user_id !== $userId) {
            return response()->json([
                'success' => false,
                'message' => 'Tidak diizinkan menghapus komentar ini'
            ], 403);
        }

        DB::beginTransaction();
        try {
            $prayer = $comment->prayer;
            $comment->delete();
            $prayer->decrement('comment_count');

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Komentar berhasil dihapus'
            ]);
        } catch (\Exception $e) {
            DB::rollback();
            return response()->json([
                'success' => false,
                'message' => 'Gagal menghapus komentar'
            ], 500);
        }
    }

    /**
     * Get prayer categories
     */
    public function getCategories(): JsonResponse
    {
        $categories = [
            ['value' => 'umum', 'label' => 'Umum'],
            ['value' => 'kesehatan', 'label' => 'Kesehatan'],
            ['value' => 'keluarga', 'label' => 'Keluarga'],
            ['value' => 'pekerjaan', 'label' => 'Pekerjaan'],
            ['value' => 'pendidikan', 'label' => 'Pendidikan'],
            ['value' => 'keuangan', 'label' => 'Keuangan'],
            ['value' => 'perjalanan', 'label' => 'Perjalanan'],
            ['value' => 'lainnya', 'label' => 'Lainnya']
        ];

        return response()->json([
            'success' => true,
            'data' => $categories,
            'message' => 'Kategori berhasil dimuat'
        ]);
    }

    /**
     * Get a random prayer for running text display
     */
    public function getRandomPrayer(Request $request): JsonResponse
    {
        try {
            // Get a random prayer
            $prayer = Prayer::with(['user:id,name'])
                ->withCount(['amins', 'comments'])
                ->inRandomOrder()
                ->first();

            if (!$prayer) {
                return response()->json([
                    'success' => false,
                    'message' => 'Tidak ada doa yang tersedia'
                ], 404);
            }

            // Add user's amin status if authenticated
            $userId = $this->getAuthenticatedUserId($request);
            $prayerArray = $this->sanitizePrayerArray($prayer->toArray());
            $prayerArray['user_has_amin'] = $userId ? $prayer->hasAminFromUser($userId) : false;

            return response()->json([
                'success' => true,
                'data' => $prayerArray,
                'message' => 'Doa acak berhasil dimuat'
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Gagal memuat doa acak'
            ], 500);
        }
    }

    /**
     * Get Islamic prayer times for a specific location and date
     */
    public function getPrayerTimes(Request $request): JsonResponse
    {
        try {
            $request->validate([
                'date' => 'required|date_format:d-m-Y',
                'latitude' => 'required|numeric|between:-90,90',
                'longitude' => 'required|numeric|between:-180,180',
                'method' => 'sometimes|integer|between:0,15'
            ]);

            $date = $request->input('date');
            $latitude = $request->input('latitude');
            $longitude = $request->input('longitude');
            $method = (int) $request->input('method', 11); // Default to Indonesian method

            // Call external prayer times API over HTTPS with TLS verification enabled
            $response = Http::timeout(10)
                ->connectTimeout(5)
                ->get("https://api.aladhan.com/v1/timings/{$date}", [
                    'latitude' => $latitude,
                    'longitude' => $longitude,
                    'method' => $method,
                    'adjustment' => 0,
                ]);

            if (!$response->successful()) {
                throw new \Exception('API call failed with status ' . $response->status());
            }

            $data = $response->json();
            
            if (!$data || !isset($data['data'])) {
                throw new \Exception("Invalid API response");
            }

            return response()->json([
                'code' => 200,
                'status' => 'OK',
                'data' => $data['data']
            ]);

        } catch (\Exception $e) {
            // Return fallback prayer times if API fails
            return response()->json([
                'code' => 200,
                'status' => 'OK',
                'data' => [
                    'timings' => [
                        'Fajr' => '05:00',
                        'Sunrise' => '06:00',
                        'Dhuhr' => '12:00',
                        'Asr' => '15:30',
                        'Maghrib' => '18:00',
                        'Isha' => '19:30'
                    ],
                    'date' => [
                        'readable' => date('d M Y'),
                        'gregorian' => [
                            'date' => date('d-m-Y')
                        ]
                    ],
                    'meta' => [
                        'method' => [
                            'name' => 'Fallback Times'
                        ]
                    ]
                ]
            ]);
        }
    }

    /**
     * Get prayer images dynamically from public folder
     */
    public function getPrayerImages(): JsonResponse
    {
        try {
            $prayerImagesPath = public_path('images/prayer');
            
            // Check if the directory exists
            if (!is_dir($prayerImagesPath)) {
                return response()->json([
                    'success' => false,
                    'message' => 'Prayer images directory not found',
                    'data' => []
                ]);
            }

            // Get all image files from the directory
            $imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
            $images = [];

            $files = scandir($prayerImagesPath);
            foreach ($files as $file) {
                if ($file === '.' || $file === '..') {
                    continue;
                }

                $filePath = $prayerImagesPath . '/' . $file;
                if (is_file($filePath)) {
                    $extension = strtolower(pathinfo($file, PATHINFO_EXTENSION));
                    if (in_array($extension, $imageExtensions)) {
                        $images[] = [
                            'filename' => $file,
                            'url' => '/images/prayer/' . $file,
                            'size' => filesize($filePath),
                            'modified' => filemtime($filePath)
                        ];
                    }
                }
            }

            // Sort by modification time (newest first) to prioritize recently added images
            usort($images, function($a, $b) {
                return $b['modified'] - $a['modified'];
            });

            return response()->json([
                'success' => true,
                'message' => 'Prayer images retrieved successfully',
                'data' => $images,
                'count' => count($images)
            ]);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve prayer images: ' . $e->getMessage(),
                'data' => []
            ], 500);
        }
    }

    /**
     * Get count of prayers for statistics
     */
    public function count(): JsonResponse
    {
        try {
            $count = Prayer::count();
            
            return response()->json([
                'status' => 'success',
                'data' => [
                    'count' => $count
                ]
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'status' => 'error',
                'message' => 'Failed to get prayer count',
                'data' => ['count' => 0]
            ], 500);
        }
    }
}

