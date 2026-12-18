<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use App\Models\User;
use App\Models\Contact;
use App\Models\Prayer;
use App\Models\SearchTerm;
use App\Models\Surah;
use App\Models\Ayah;
use App\Models\AdminOtpCode;
use App\Models\Visitor;
use App\Mail\AdminOtpMail;
use App\Services\AdminDashboardCacheService;

class AdminController extends Controller
{
    protected AdminDashboardCacheService $dashboardCache;

    public function __construct(AdminDashboardCacheService $dashboardCache)
    {
        $this->dashboardCache = $dashboardCache;
    }
    /**
     * Show the admin login form.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function showLoginForm()
    {
        return response()->json([
            'message' => 'Admin login form ready'
        ]);
    }

    /**
     * Send OTP to admin email.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function sendOtp(Request $request)
    {
        Log::info('Admin OTP request received', [
            'email' => $request->get('email'),
            'ip' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);

        $request->validate([
            'email' => ['required', 'email'],
        ]);

        // Check if the email belongs to an admin user
        $user = User::where('email', $request->email)->first();
        
        if (!$user || !$user->isAdmin()) {
            return response()->json([
                'message' => 'Unauthorized. Only admin users can request OTP.'
            ], 403);
        }

        try {
            // Create new OTP
            $otpCode = AdminOtpCode::createForEmail(
                $request->email,
                $request->ip(),
                $request->userAgent()
            );

            // Send OTP via email
            Mail::to($request->email)->send(new AdminOtpMail($otpCode));

            Log::info('Admin OTP sent successfully', [
                'email' => $request->email,
                'user_id' => $user->id,
                'ip' => $request->ip(),
                'expires_at' => $otpCode->expires_at,
            ]);

            return response()->json([
                'message' => 'Kode OTP telah dikirim ke email Anda. Silakan periksa inbox.',
                'expires_at' => $otpCode->expires_at->format('Y-m-d H:i:s'),
            ]);

        } catch (\Exception $e) {
            Log::error('Failed to send admin OTP', [
                'email' => $request->email,
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Gagal mengirim kode OTP. Silakan coba lagi.'
            ], 500);
        }
    }

    /**
     * Handle an admin login request with OTP.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'otp_code' => ['required', 'string', 'size:6'],
        ]);

        // Find admin user first
        $user = User::where('email', $credentials['email'])->first();
        
        if (!$user || !$user->isAdmin()) {
            return response()->json([
                'message' => 'Unauthorized. Only admin users can access this area.'
            ], 403);
        }

        $attemptKey = 'admin_otp_attempts:' . sha1(strtolower($credentials['email']) . '|' . $request->ip());
        $attempts = (int) Cache::get($attemptKey, 0);
        if ($attempts >= 5) {
            return response()->json([
                'message' => 'Terlalu banyak percobaan OTP gagal. Silakan tunggu 10 menit atau minta kode OTP baru.'
            ], 429);
        }

        // Verify OTP
        $otpRecord = AdminOtpCode::findValidOtp($credentials['email'], $credentials['otp_code']);
        
        if (!$otpRecord) {
            Cache::put($attemptKey, $attempts + 1, now()->addMinutes(10));

            Log::warning('Invalid admin OTP attempt', [
                'email' => $credentials['email'],
                'user_id' => $user->id,
                'ip' => $request->ip(),
                'attempts' => $attempts + 1,
            ]);

            return response()->json([
                'message' => 'Kode OTP tidak valid atau sudah kadaluarsa.'
            ], 422);
        }

        // Clear failed attempt counter and mark OTP as used
        Cache::forget($attemptKey);
        $otpRecord->markAsUsed();

        // Log successful admin login
        Log::info('Admin user logged in successfully with OTP', [
            'user_id' => $user->id,
            'email' => $user->email,
            'ip' => $request->ip(),
            'otp_used' => $otpRecord->id,
        ]);

        // Login the user
        Auth::login($user, $request->boolean('remember'));

        // Always use session-based authentication for admin panel
        // The React admin panel relies on sessions, not tokens
        $request->session()->regenerate();
        
        Log::info('Admin session created', [
            'user_id' => $user->id,
            'auth_check' => Auth::check()
        ]);
        
        return response()->json([
            'message' => 'Admin logged in successfully',
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'is_admin' => $user->is_admin,
            ]
        ]);
    }

    /**
     * Handle an admin logout request.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function logout(Request $request)
    {
        $userId = Auth::id();
        Log::info('Admin user logout request', [
            'user_id' => $userId,
            'session_id' => $request->session()->getId()
        ]);

        if ($user = Auth::user()) {
            if (method_exists($user, 'tokens')) {
                $user->tokens()->delete();
            }
        }

        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json([
            'message' => 'Admin logged out successfully'
        ]);
    }

    /**
     * Get admin dashboard data.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function dashboard(Request $request)
    {
        Log::info('Dashboard request received', [
            'auth_check' => Auth::check(),
            'user_id' => Auth::id(),
            'is_admin' => Auth::check() ? Auth::user()->isAdmin() : false,
            'session_id' => $request->hasSession() ? $request->session()->getId() : null,
        ]);

        if (!Auth::check()) {
            Log::warning('Dashboard access denied - not authenticated');
            return response()->json(['message' => 'Unauthenticated'], 401);
        }

        if (!Auth::user()->isAdmin()) {
            Log::warning('Dashboard access denied - not admin', ['user_id' => Auth::id()]);
            return response()->json(['message' => 'Unauthorized. Admin access required.'], 403);
        }

        $forceRefresh = $request->boolean('refresh') || $request->boolean('force');
        $dashboardData = $this->dashboardCache->getDashboardData($forceRefresh);

        return response()->json($dashboardData);
    }

    /**
     * Get users list for admin.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getUsers(Request $request)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = User::query();

        // Search functionality
        if ($request->has('search') && $request->search) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'LIKE', "%{$search}%")
                  ->orWhere('email', 'LIKE', "%{$search}%");
            });
        }

        // Pagination
        $perPage = $request->get('per_page', 20);
        $users = $query->latest()->paginate($perPage);

        return response()->json($users);
    }

    /**
     * Get contacts list for admin.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getContacts(Request $request)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Contact::query();

        // Search functionality
        if ($request->has('search') && $request->search) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('name', 'LIKE', "%{$search}%")
                  ->orWhere('email', 'LIKE', "%{$search}%")
                  ->orWhere('subject', 'LIKE', "%{$search}%")
                  ->orWhere('message', 'LIKE', "%{$search}%");
            });
        }

        // Pagination
        $perPage = $request->get('per_page', 20);
        $contacts = $query->latest()->paginate($perPage);

        return response()->json($contacts);
    }

    /**
     * Get prayers list for admin.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getPrayers(Request $request)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $query = Prayer::with('user');

        // Search functionality
        if ($request->has('search') && $request->search) {
            $search = $request->search;
            $query->where(function ($q) use ($search) {
                $q->where('content', 'LIKE', "%{$search}%")
                  ->orWhereHas('user', function ($userQuery) use ($search) {
                      $userQuery->where('name', 'LIKE', "%{$search}%");
                  });
            });
        }

        // Pagination
        $perPage = $request->get('per_page', 20);
        $prayers = $query->latest()->paginate($perPage);

        return response()->json($prayers);
    }

    /**
     * Get CSRF token for admin authentication.
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function getCsrfToken(Request $request)
    {
        // Start session if not already started
        if (!$request->session()->isStarted()) {
            $request->session()->start();
        }

        // JANGAN regenerateToken() di sini!
        // Memanggil regenerateToken() akan membatalkan token yang ada di sesi aktif
        // dan menyebabkan semua request berikutnya gagal dengan 419 CSRF mismatch.
        // Token hanya boleh di-regenerate saat login/logout.
        $csrfToken = csrf_token();

        return response()->json([
            'csrf_token' => $csrfToken
        ]);
    }

    /**
     * Get admin prayer data for dashboard.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function adminPrayerData(Request $request)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        // Get admin user
        $admin = Auth::user();

        // Get prayers data
        $prayers = Prayer::with('user')
            ->whereHas('user', function ($query) use ($admin) {
                $query->where('id', $admin->id);
            })
            ->get();

        return response()->json($prayers);
    }

    /**
     * Mark contact as read.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  int  $contactId
     * @return \Illuminate\Http\JsonResponse
     */
    public function markContactAsRead(Request $request, $contactId)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        try {
            $contact = Contact::findOrFail($contactId);
            $contact->is_read = true;
            $contact->save();

            // Invalidate contact dashboard cache
            $this->dashboardCache->clearContacts();

            Log::info('Contact marked as read', [
                'contact_id' => $contactId,
                'admin_id' => Auth::user()->id,
                'admin_email' => Auth::user()->email
            ]);

            return response()->json([
                'message' => 'Kontak berhasil ditandai sebagai sudah dibaca'
            ]);
        } catch (\Exception $e) {
            Log::error('Error marking contact as read', [
                'contact_id' => $contactId,
                'error' => $e->getMessage(),
                'admin_id' => Auth::user()->id
            ]);

            return response()->json([
                'message' => 'Terjadi kesalahan saat menandai kontak sebagai sudah dibaca'
            ], 500);
        }
    }

    /**
     * Reply to contact message.
     *
     * @param  \Illuminate\Http\Request  $request
     * @param  int  $contactId
     * @return \Illuminate\Http\JsonResponse
     */
    public function replyToContact(Request $request, $contactId)
    {
        if (!Auth::check() || !Auth::user()->isAdmin()) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        $request->validate([
            'message' => 'required|string|max:5000'
        ]);

        try {
            $contact = Contact::findOrFail($contactId);
            
            // Send email reply
            Mail::send('emails.contact-reply', [
                'contact' => $contact,
                'reply_message' => $request->message,
                'admin_name' => Auth::user()->name
            ], function ($message) use ($contact) {
                $message->to($contact->email, $contact->name)
                        ->subject('Re: ' . $contact->subject . ' - Balasan dari IndoQuran')
                        ->from(config('mail.from.address'), config('mail.from.name'));
            });

            // Mark as read after replying
            $contact->is_read = true;
            $contact->save();

            // Invalidate contact dashboard cache
            $this->dashboardCache->clearContacts();

            Log::info('Contact reply sent', [
                'contact_id' => $contactId,
                'contact_email' => $contact->email,
                'admin_id' => Auth::user()->id,
                'admin_email' => Auth::user()->email,
                'reply_length' => strlen($request->message)
            ]);

            return response()->json([
                'message' => 'Balasan berhasil dikirim'
            ]);
        } catch (\Exception $e) {
            Log::error('Error sending contact reply', [
                'contact_id' => $contactId,
                'error' => $e->getMessage(),
                'admin_id' => Auth::user()->id
            ]);

            return response()->json([
                'message' => 'Terjadi kesalahan saat mengirim balasan'
            ], 500);
        }
    }

    /**
     * Download a contact attachment (admin only) from private storage.
     */
    public function downloadContactAttachment(int $contactId)
    {
        $contact = Contact::findOrFail($contactId);

        if (empty($contact->attachment_path)) {
            return response()->json(['message' => 'Lampiran tidak ditemukan'], 404);
        }

        $safeName = basename($contact->attachment_original_name ?: $contact->attachment_path);

        if (Storage::disk('local')->exists($contact->attachment_path)) {
            return Storage::disk('local')->download($contact->attachment_path, $safeName);
        }

        // Legacy fallback for attachments stored before private disk migration
        if (Storage::disk('public')->exists($contact->attachment_path)) {
            return Storage::disk('public')->download($contact->attachment_path, $safeName);
        }

        return response()->json(['message' => 'File lampiran tidak tersedia'], 404);
    }
}
