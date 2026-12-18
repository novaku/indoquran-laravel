import React, { useState, useEffect, useMemo, useRef } from 'react';
import { sanitizeHtml } from '../utils/sanitizeHtml';
import '../../../css/_fonts.css';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { 
    IoBookmark, 
    IoBookmarkOutline,
    IoHeart, 
    IoHeartOutline, 
    IoSearchOutline, 
    IoTrashOutline, 
    IoChevronDown, 
    IoChevronUp, 
    IoPencilOutline, 
    IoCheckmarkOutline, 
    IoCloseOutline,
    IoPlayCircle,
    IoPauseCircle,
    IoCopyOutline,
    IoShareSocialOutline,
    IoBookOutline,
    IoSparkles,
    IoTimeOutline,
    IoDocumentTextOutline,
    IoArrowForward,
    IoCheckmarkCircle,
    IoVolumeMediumOutline,
    IoLogoWhatsapp
} from 'react-icons/io5';
import toast from 'react-hot-toast';
import { 
    getUserBookmarks, 
    toggleBookmarkByNumbers,
    toggleFavorite,
    toggleLocalFavorite,
    updateBookmarkNotesByNumbers, 
    removeLocalBookmark,
    getLocalLastRead
} from '../services/BookmarkService';
import {
    getUserHaditsBookmarks,
    getLocalHaditsBookmarks,
    saveLocalHaditsBookmarks,
    toggleHaditsFavorite,
    updateHaditsNotes,
    removeHaditsBookmark,
    syncLocalHaditsBookmarksToServer
} from '../services/HaditsBookmarkService';
import { useArabicSpeech } from '../hooks/useArabicSpeech';
import HaditsAudioPlayer from '../components/HaditsAudioPlayer';
import { getReadingProgress } from '../services/ReadingProgressService';
import { useAuth } from '../hooks/useAuth.jsx';
import LoadingSpinner from '../components/LoadingSpinner';
import SEOHead from '../components/SEOHead';
import KhatamTrackerCard from '../components/KhatamTrackerCard';
import { scrollToTop } from '../utils/scrollUtils';

function UserBookmarksPage() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();

    // Primary Content Type: 'quran' | 'hadits'
    const initialContentType = searchParams.get('type') === 'hadits' || searchParams.get('tab') === 'hadits' ? 'hadits' : 'quran';
    const [contentType, setContentType] = useState(initialContentType);

    const handleSwitchContentType = (type) => {
        setContentType(type);
        const newParams = new URLSearchParams(searchParams);
        if (type === 'hadits') {
            newParams.set('type', 'hadits');
        } else {
            newParams.delete('type');
            newParams.delete('tab');
        }
        setSearchParams(newParams, { replace: true });
    };

    // Hadits States
    const [haditsBookmarks, setHaditsBookmarks] = useState([]);
    const [haditsActiveTab, setHaditsActiveTab] = useState('semua'); // 'semua', 'favorit', 'catatan'
    const [haditsSearchTerm, setHaditsSearchTerm] = useState('');
    const [selectedKitabFilter, setSelectedKitabFilter] = useState('all');
    const [haditsSortBy, setHaditsSortBy] = useState('recent'); // 'recent', 'number'
    const [expandedKitabs, setExpandedKitabs] = useState({});
    const [haditsEditingNotes, setHaditsEditingNotes] = useState({});
    const [haditsTempNotes, setHaditsTempNotes] = useState({});
    const haditsSpeech = useArabicSpeech();

    // Helper to check if explanation text has meaningful content
    const hasPenjelasanContent = (text) => {
        if (!text || typeof text !== 'string') return false;
        return text.replace(/<[^>]*>/g, '').trim().length > 0;
    };

    // Show/hide explanation for hadits bookmarks (default is hidden)
    const [expandedHaditsPenjelasan, setExpandedHaditsPenjelasan] = useState({});
    const [fetchedPenjelasan, setFetchedPenjelasan] = useState({});
    const [loadingPenjelasan, setLoadingPenjelasan] = useState({});
    const [fetchedIndo, setFetchedIndo] = useState({});
    const [loadingIndo, setLoadingIndo] = useState({});

    // Helper to get Indonesian translation from various legacy keys or fetched state
    const getHaditsIndonesia = (item) => {
        if (!item) return '';
        const itemKey = `${item.kitab_slug}_${item.number}`;
        return (
            item.indonesia ||
            item.terjemah ||
            item.terjemahan ||
            item.text_indonesia ||
            item.text_indonesian ||
            item.arti ||
            fetchedIndo[itemKey] ||
            ''
        );
    };

    // Helper to format transmission rawi brackets [ ... ] nicely
    const formatHaditsTranslation = (text) => {
        if (!text) return null;
        if (/<[a-z][\s\S]*>/i.test(text)) {
            return (
                <div
                    className="prose prose-sm sm:prose max-w-none text-gray-700 leading-relaxed select-text"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(text) }}
                />
            );
        }

        const parts = text.split(/(\[[^\]]+\])/g);
        return (
            <p className="text-gray-700 text-sm sm:text-base leading-relaxed select-text">
                {parts.map((part, idx) => {
                    if (part.startsWith('[') && part.endsWith(']')) {
                        const inner = part.slice(1, -1);
                        return (
                            <span
                                key={idx}
                                className="inline-block bg-emerald-50 text-emerald-800 font-medium px-1.5 py-0.5 rounded text-xs sm:text-sm border border-emerald-100/70 mx-0.5"
                                title="Perawi / Sanad Hadits"
                            >
                                {inner}
                            </span>
                        );
                    }
                    return part;
                })}
            </p>
        );
    };

    // Hydrate missing translation or details for hadith bookmarks asynchronously
    const hydrateMissingHaditsData = async (items) => {
        if (!Array.isArray(items) || items.length === 0) return;

        const needsHydration = items.filter(item => {
            const currentIndo = getHaditsIndonesia(item);
            return (!currentIndo || !currentIndo.trim()) && item.kitab_slug && item.number !== undefined;
        });

        if (needsHydration.length === 0) return;

        const loadingMap = {};
        needsHydration.forEach(item => {
            const key = `${item.kitab_slug}_${item.number}`;
            loadingMap[key] = true;
        });
        setLoadingIndo(prev => ({ ...prev, ...loadingMap }));

        const updatedBookmarksMap = {};
        let hasUpdates = false;

        await Promise.all(
            needsHydration.map(async (item) => {
                const itemKey = `${item.kitab_slug}_${item.number}`;
                try {
                    const res = await fetch(`/api/hadits/${item.kitab_slug}/${item.number}`);
                    if (res.ok) {
                        const data = await res.json();
                        const h = data?.hadits || data?.data;
                        if (h) {
                            const indo = h.indonesia || h.terjemah || h.terjemahan || '';
                            if (indo) {
                                hasUpdates = true;
                                setFetchedIndo(prev => ({ ...prev, [itemKey]: indo }));
                                updatedBookmarksMap[itemKey] = {
                                    indonesia: indo,
                                    arab: h.arab || item.arab,
                                    penjelasan: h.penjelasan || item.penjelasan,
                                    kategori: h.kategori || item.kategori,
                                    kitab_name: h.kitab || item.kitab_name,
                                };
                            }
                            if (h.penjelasan) {
                                setFetchedPenjelasan(prev => ({ ...prev, [itemKey]: h.penjelasan }));
                            }
                        }
                    }
                } catch (err) {
                    console.warn(`Gagal memuat detail hadits ${itemKey}:`, err);
                } finally {
                    setLoadingIndo(prev => ({ ...prev, [itemKey]: false }));
                }
            })
        );

        if (hasUpdates) {
            setHaditsBookmarks(prevList => {
                const nextList = prevList.map(b => {
                    const key = `${b.kitab_slug}_${b.number}`;
                    if (updatedBookmarksMap[key]) {
                        return { ...b, ...updatedBookmarksMap[key] };
                    }
                    return b;
                });
                saveLocalHaditsBookmarks(nextList);
                return nextList;
            });
        }
    };

    // Hydrate single hadith translation manually
    const hydrateSingleHadits = async (item) => {
        const itemKey = `${item.kitab_slug}_${item.number}`;
        setLoadingIndo(prev => ({ ...prev, [itemKey]: true }));
        try {
            const res = await fetch(`/api/hadits/${item.kitab_slug}/${item.number}`);
            if (res.ok) {
                const data = await res.json();
                const h = data?.hadits || data?.data;
                if (h) {
                    const indo = h.indonesia || h.terjemah || h.terjemahan || '';
                    if (indo) {
                        setFetchedIndo(prev => ({ ...prev, [itemKey]: indo }));
                        setHaditsBookmarks(prevList => {
                            const nextList = prevList.map(b => {
                                if (b.kitab_slug === item.kitab_slug && Number(b.number) === Number(item.number)) {
                                    return {
                                        ...b,
                                        indonesia: indo,
                                        arab: h.arab || b.arab,
                                        penjelasan: h.penjelasan || b.penjelasan,
                                    };
                                }
                                return b;
                            });
                            saveLocalHaditsBookmarks(nextList);
                            return nextList;
                        });
                        toast.success('Terjemahan berhasil dimuat');
                    }
                    if (h.penjelasan) {
                        setFetchedPenjelasan(prev => ({ ...prev, [itemKey]: h.penjelasan }));
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load hadits detail:', err);
            toast.error('Gagal memuat terjemahan hadits');
        } finally {
            setLoadingIndo(prev => ({ ...prev, [itemKey]: false }));
        }
    };

    const toggleHaditsPenjelasan = async (itemKey, item) => {
        const nextState = !expandedHaditsPenjelasan[itemKey];
        setExpandedHaditsPenjelasan(prev => ({
            ...prev,
            [itemKey]: nextState
        }));

        // If opening and item doesn't have penjelasan in memory/local storage, fetch it on-demand
        if (nextState && !item.penjelasan && !fetchedPenjelasan[itemKey] && !loadingPenjelasan[itemKey]) {
            setLoadingPenjelasan(prev => ({ ...prev, [itemKey]: true }));
            try {
                const res = await fetch(`/api/hadits/${item.kitab_slug}/${item.number}`);
                if (res.ok) {
                    const data = await res.json();
                    const h = data?.hadits || data?.data;
                    if (h?.penjelasan) {
                        setFetchedPenjelasan(prev => ({ ...prev, [itemKey]: h.penjelasan }));
                    }
                    const indo = h?.indonesia || h?.terjemah || h?.terjemahan;
                    if (indo && !getHaditsIndonesia(item)) {
                        setFetchedIndo(prev => ({ ...prev, [itemKey]: indo }));
                    }
                }
            } catch (err) {
                console.warn('Failed to fetch hadits penjelasan:', err);
            } finally {
                setLoadingPenjelasan(prev => ({ ...prev, [itemKey]: false }));
            }
        }
    };

    const loadHaditsBookmarks = async () => {
        const cached = getLocalHaditsBookmarks();
        if (cached && cached.length > 0) {
            setHaditsBookmarks(cached);
            hydrateMissingHaditsData(cached);
        }

        try {
            if (user) {
                await syncLocalHaditsBookmarksToServer();
            }
            const list = await getUserHaditsBookmarks();
            if (list) {
                setHaditsBookmarks(list);
                hydrateMissingHaditsData(list);
            }
        } catch (e) {
            console.error('Failed to load hadits bookmarks:', e);
        }
    };

    // Quran Data states
    const [bookmarks, setBookmarks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [lastRead, setLastRead] = useState(null);
    const [loadingLastRead, setLoadingLastRead] = useState(true);

    // Filter & Search states
    const [activeTab, setActiveTab] = useState('semua'); // 'semua', 'favorit', 'catatan', 'terakhir'
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedSurahFilter, setSelectedSurahFilter] = useState('all');
    const [sortBy, setSortBy] = useState('mushaf'); // 'mushaf' (1->114), 'recent' (newest first)

    // UI Interactive states
    const [expandedSurahs, setExpandedSurahs] = useState({});
    const [editingNotes, setEditingNotes] = useState({});
    const [tempNotes, setTempNotes] = useState({});
    const [updatingNotes, setUpdatingNotes] = useState({});
    
    // Audio Player states
    const [currentPlayingAyah, setCurrentPlayingAyah] = useState(null); // 'surah-ayah' key
    const [isAudioLoading, setIsAudioLoading] = useState(false);
    const audioRef = useRef(null);

    // Initial data loading
    useEffect(() => {
        scrollToTop();
        loadBookmarks();
        loadLastRead();
        loadHaditsBookmarks();

        // Listen for storage events (e.g., if bookmark is added in another tab/component)
        const handleStorageUpdate = () => {
            loadBookmarks();
            loadLastRead();
        };
        const handleHaditsStorageUpdate = () => {
            loadHaditsBookmarks();
        };

        window.addEventListener('indoquran_bookmarks_updated', handleStorageUpdate);
        window.addEventListener('indoquran_hadits_bookmarks_updated', handleHaditsStorageUpdate);

        return () => {
            window.removeEventListener('indoquran_bookmarks_updated', handleStorageUpdate);
            window.removeEventListener('indoquran_hadits_bookmarks_updated', handleHaditsStorageUpdate);
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current = null;
            }
            haditsSpeech.stop();
        };
    }, [user]);

    const loadBookmarks = async () => {
        try {
            setLoading(true);
            const data = await getUserBookmarks();
            setBookmarks(data || []);
            
            // Default: hide all surahs (collapsed)
            setExpandedSurahs({});
        } catch (err) {
            console.error('Error loading bookmarks:', err);
            toast.error('Gagal memuat daftar penanda.');
        } finally {
            setLoading(false);
        }
    };

    const loadLastRead = async () => {
        try {
            setLoadingLastRead(true);
            if (user) {
                const res = await getReadingProgress();
                if (res && res.status === 'success' && res.data) {
                    setLastRead(res.data);
                    return;
                }
            }
            // Fallback to local
            const localLR = getLocalLastRead();
            if (localLR) {
                setLastRead(localLR);
            }
        } catch (err) {
            console.warn('Error loading last read:', err);
            const localLR = getLocalLastRead();
            if (localLR) setLastRead(localLR);
        } finally {
            setLoadingLastRead(false);
        }
    };

    // Audio Murottal Player
    const playAyahAudio = (surahNumber, ayahNumber) => {
        const key = `${surahNumber}-${ayahNumber}`;

        if (currentPlayingAyah === key && audioRef.current && !audioRef.current.paused) {
            audioRef.current.pause();
            setCurrentPlayingAyah(null);
            return;
        }

        if (audioRef.current) {
            audioRef.current.pause();
        }

        setIsAudioLoading(true);
        const formattedSurah = String(surahNumber).padStart(3, '0');
        const formattedAyah = String(ayahNumber).padStart(3, '0');
        const audioUrl = `https://everyayah.com/data/Alafasy_128kbps/${formattedSurah}${formattedAyah}.mp3`;

        const newAudio = new Audio(audioUrl);
        audioRef.current = newAudio;

        newAudio.oncanplay = () => {
            setIsAudioLoading(false);
            newAudio.play().catch(() => {
                toast.error('Gagal memutar audio murottal');
                setCurrentPlayingAyah(null);
                setIsAudioLoading(false);
            });
            setCurrentPlayingAyah(key);
        };

        newAudio.onended = () => {
            setCurrentPlayingAyah(null);
        };

        newAudio.onerror = () => {
            setIsAudioLoading(false);
            setCurrentPlayingAyah(null);
            toast.error('Audio tidak tersedia untuk ayat ini');
        };
    };

    // Toggle Favorite
    const handleToggleFavorite = async (bookmark) => {
        const isCurrentlyFav = bookmark.pivot?.is_favorite || false;
        const newFavState = !isCurrentlyFav;

        // Optimistic UI update
        setBookmarks(prev => prev.map(b => 
            (b.surah_number === bookmark.surah_number && b.ayah_number === bookmark.ayah_number)
                ? { ...b, pivot: { ...(b.pivot || {}), is_favorite: newFavState } }
                : b
        ));

        if (user && bookmark.id && typeof bookmark.id === 'number') {
            try {
                await toggleFavorite(bookmark.id);
                toast.success(newFavState ? 'Ditambahkan ke favorit ❤️' : 'Dihapus dari favorit');
            } catch (error) {
                console.error('Error toggling favorite:', error);
                // Revert
                setBookmarks(prev => prev.map(b => 
                    (b.surah_number === bookmark.surah_number && b.ayah_number === bookmark.ayah_number)
                        ? { ...b, pivot: { ...(b.pivot || {}), is_favorite: isCurrentlyFav } }
                        : b
                ));
                toast.error('Gagal memperbarui status favorit');
            }
        } else {
            toggleLocalFavorite(bookmark.surah_number, bookmark.ayah_number);
            toast.success(newFavState ? 'Ditambahkan ke favorit ❤️' : 'Dihapus dari favorit');
        }
    };

    // Delete Bookmark
    const handleDeleteBookmark = async (bookmark) => {
        const surahNum = bookmark.surah_number;
        const ayahNum = bookmark.ayah_number;

        // Optimistic update
        setBookmarks(prev => prev.filter(
            b => !(b.surah_number === surahNum && b.ayah_number === ayahNum)
        ));

        if (user) {
            try {
                await toggleBookmarkByNumbers(surahNum, ayahNum);
                toast.success(`Penanda Surah ${surahNum}:${ayahNum} dihapus`);
            } catch (err) {
                console.error('Error removing bookmark:', err);
                toast.error('Gagal menghapus penanda');
                loadBookmarks(); // reload
            }
        } else {
            removeLocalBookmark(surahNum, ayahNum);
            toast.success(`Penanda Surah ${surahNum}:${ayahNum} dihapus`);
        }
    };

    // Notes Handlers
    const startEditingNotes = (bookmarkKey, currentNotes) => {
        setEditingNotes(prev => ({ ...prev, [bookmarkKey]: true }));
        setTempNotes(prev => ({ ...prev, [bookmarkKey]: currentNotes || '' }));
    };

    const cancelEditingNotes = (bookmarkKey) => {
        setEditingNotes(prev => ({ ...prev, [bookmarkKey]: false }));
        setTempNotes(prev => ({ ...prev, [bookmarkKey]: '' }));
    };

    const saveNotes = async (bookmark) => {
        const bookmarkKey = `${bookmark.surah_number}-${bookmark.ayah_number}`;
        const notes = tempNotes[bookmarkKey] || '';
        
        try {
            setUpdatingNotes(prev => ({ ...prev, [bookmarkKey]: true }));
            
            await updateBookmarkNotesByNumbers(
                bookmark.surah_number,
                bookmark.ayah_number,
                notes
            );
            
            // Update the bookmark in local state
            setBookmarks(prev => prev.map(b => 
                (b.surah_number === bookmark.surah_number && b.ayah_number === bookmark.ayah_number)
                    ? { ...b, pivot: { ...(b.pivot || {}), notes: notes } }
                    : b
            ));
            
            setEditingNotes(prev => ({ ...prev, [bookmarkKey]: false }));
            toast.success('Catatan berhasil disimpan! 📝');
        } catch (error) {
            console.error('Error saving notes:', error);
            toast.error('Gagal menyimpan catatan');
        } finally {
            setUpdatingNotes(prev => ({ ...prev, [bookmarkKey]: false }));
        }
    };

    // Copy Verse Text
    const handleCopyVerse = (bookmark) => {
        const surahName = bookmark.surah?.name_indonesian || bookmark.surah?.name_latin || `Surah ${bookmark.surah_number}`;
        const text = `${bookmark.text_arabic || ''}\n\n"${bookmark.text_indonesian || ''}"\n\n(QS. ${surahName} [${bookmark.surah_number}]: ${bookmark.ayah_number})\nhttps://indoquran.web.id/surah/${bookmark.surah_number}/${bookmark.ayah_number}`;
        
        navigator.clipboard.writeText(text).then(() => {
            toast.success('Teks ayat berhasil disalin!');
        }).catch(() => {
            toast.error('Gagal menyalin teks');
        });
    };

    // Share Verse
    const handleShareVerse = (bookmark) => {
        const surahName = bookmark.surah?.name_indonesian || bookmark.surah?.name_latin || `Surah ${bookmark.surah_number}`;
        const shareData = {
            title: `QS. ${surahName} Ayat ${bookmark.ayah_number} - IndoQuran`,
            text: `${bookmark.text_arabic || ''}\n\n"${bookmark.text_indonesian || ''}"\n(QS. ${surahName}: ${bookmark.ayah_number})`,
            url: `https://indoquran.web.id/surah/${bookmark.surah_number}/${bookmark.ayah_number}`
        };

        if (navigator.share) {
            navigator.share(shareData).catch(() => {});
        } else {
            handleCopyVerse(bookmark);
        }
    };

    const toggleSurahExpanded = (surahNumber) => {
        setExpandedSurahs(prev => ({
            ...prev,
            [surahNumber]: !prev[surahNumber]
        }));
    };

    // Derived Statistics
    const totalCount = bookmarks.length;
    const favoritesCount = useMemo(() => bookmarks.filter(b => b.pivot?.is_favorite).length, [bookmarks]);
    const notesCount = useMemo(() => bookmarks.filter(b => b.pivot?.notes && b.pivot.notes.trim().length > 0).length, [bookmarks]);

    // Unique Surahs list for dropdown filter
    const availableSurahs = useMemo(() => {
        const map = new Map();
        bookmarks.forEach(b => {
            if (!map.has(b.surah_number)) {
                map.set(b.surah_number, {
                    number: b.surah_number,
                    name: b.surah?.name_indonesian || b.surah?.name_latin || `Surah ${b.surah_number}`
                });
            }
        });
        return Array.from(map.values()).sort((a, b) => a.number - b.number);
    }, [bookmarks]);

    // Filtered and Sorted Bookmarks
    const filteredBookmarks = useMemo(() => {
        return bookmarks.filter(bookmark => {
            // Tab filter
            if (activeTab === 'favorit' && !bookmark.pivot?.is_favorite) return false;
            if (activeTab === 'catatan' && (!bookmark.pivot?.notes || bookmark.pivot.notes.trim() === '')) return false;

            // Surah dropdown filter
            if (selectedSurahFilter !== 'all' && bookmark.surah_number !== parseInt(selectedSurahFilter)) {
                return false;
            }

            // Search term filter
            if (searchTerm.trim() !== '') {
                const q = searchTerm.toLowerCase();
                const surahName = (bookmark.surah?.name_indonesian || bookmark.surah?.name_latin || '').toLowerCase();
                const arabic = (bookmark.text_arabic || '').toLowerCase();
                const indo = (bookmark.text_indonesian || '').toLowerCase();
                const notes = (bookmark.pivot?.notes || '').toLowerCase();
                return surahName.includes(q) || arabic.includes(q) || indo.includes(q) || notes.includes(q);
            }

            return true;
        });
    }, [bookmarks, activeTab, selectedSurahFilter, searchTerm]);

    // Grouping by Surah
    const groupedBookmarks = useMemo(() => {
        const grouped = filteredBookmarks.reduce((acc, bookmark) => {
            const surahNumber = bookmark.surah_number;
            const surahName = bookmark.surah?.name_indonesian || bookmark.surah?.name_latin || `Surah ${surahNumber}`;
            const surahArabic = bookmark.surah?.name_arabic || '';
            const revelationPlace = bookmark.surah?.revelation_place || '';
            const key = `surah-${surahNumber}`;

            if (!acc[key]) {
                acc[key] = {
                    surah_number: surahNumber,
                    surah_name: surahName,
                    surah_arabic: surahArabic,
                    revelation_place: revelationPlace,
                    ayahs: []
                };
            }
            acc[key].ayahs.push(bookmark);
            return acc;
        }, {});

        let surahList = Object.values(grouped);

        if (sortBy === 'mushaf') {
            surahList.sort((a, b) => a.surah_number - b.surah_number);
            surahList.forEach(s => s.ayahs.sort((a, b) => a.ayah_number - b.ayah_number));
        } else {
            // Sort by most recently added
            surahList.forEach(s => {
                s.ayahs.sort((a, b) => {
                    const dateA = new Date(a.pivot?.created_at || 0).getTime();
                    const dateB = new Date(b.pivot?.created_at || 0).getTime();
                    return dateB - dateA;
                });
            });
        }

        return surahList;
    }, [filteredBookmarks, sortBy]);

    const isAllExpanded = useMemo(() => {
        if (groupedBookmarks.length === 0) return false;
        return groupedBookmarks.every(g => expandedSurahs[g.surah_number]);
    }, [groupedBookmarks, expandedSurahs]);

    const toggleAllSurahs = () => {
        if (isAllExpanded) {
            setExpandedSurahs({});
        } else {
            const allExp = {};
            groupedBookmarks.forEach(g => {
                allExp[g.surah_number] = true;
            });
            setExpandedSurahs(allExp);
        }
    };

    // Hadits Filter & Grouping calculations
    const availableKitabs = useMemo(() => {
        const map = new Map();
        haditsBookmarks.forEach(b => {
            if (!map.has(b.kitab_slug)) {
                map.set(b.kitab_slug, {
                    slug: b.kitab_slug,
                    name: b.kitab_name,
                    arab: b.kitab_arab
                });
            }
        });
        return Array.from(map.values());
    }, [haditsBookmarks]);

    const filteredHaditsBookmarks = useMemo(() => {
        return haditsBookmarks.filter(item => {
            if (haditsActiveTab === 'favorit' && !item.is_favorite) return false;
            if (haditsActiveTab === 'catatan' && (!item.notes || !item.notes.trim())) return false;
            if (selectedKitabFilter !== 'all' && item.kitab_slug !== selectedKitabFilter) return false;

            if (haditsSearchTerm.trim()) {
                const q = haditsSearchTerm.toLowerCase();
                const matchNumber = String(item.number).includes(q);
                const matchKitab = (item.kitab_name || '').toLowerCase().includes(q);
                const matchIndonesia = (getHaditsIndonesia(item) || '').toLowerCase().includes(q);
                const matchArab = (item.arab || '').includes(q);
                const matchNotes = (item.notes || '').toLowerCase().includes(q);
                if (!matchNumber && !matchKitab && !matchIndonesia && !matchArab && !matchNotes) {
                    return false;
                }
            }

            return true;
        });
    }, [haditsBookmarks, haditsActiveTab, selectedKitabFilter, haditsSearchTerm]);

    const groupedHadits = useMemo(() => {
        const grouped = filteredHaditsBookmarks.reduce((acc, item) => {
            const key = item.kitab_slug;
            if (!acc[key]) {
                acc[key] = {
                    kitab_slug: item.kitab_slug,
                    kitab_name: item.kitab_name,
                    kitab_arab: item.kitab_arab,
                    items: []
                };
            }
            acc[key].items.push(item);
            return acc;
        }, {});

        const list = Object.values(grouped);
        list.forEach(g => {
            if (haditsSortBy === 'number') {
                g.items.sort((a, b) => Number(a.number) - Number(b.number));
            } else {
                g.items.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
            }
        });

        return list;
    }, [filteredHaditsBookmarks, haditsSortBy]);

    const isAllKitabsExpanded = useMemo(() => {
        if (groupedHadits.length === 0) return false;
        return groupedHadits.every(g => Boolean(expandedKitabs[g.kitab_slug]));
    }, [groupedHadits, expandedKitabs]);

    const toggleAllKitabs = () => {
        if (isAllKitabsExpanded) {
            setExpandedKitabs({});
        } else {
            const allOpen = {};
            groupedHadits.forEach(g => { allOpen[g.kitab_slug] = true; });
            setExpandedKitabs(allOpen);
        }
    };

    const toggleKitabExpanded = (slug) => {
        setExpandedKitabs(prev => ({
            ...prev,
            [slug]: !prev[slug]
        }));
    };

    const totalHaditsCount = haditsBookmarks.length;
    const haditsFavoritesCount = haditsBookmarks.filter(b => b.is_favorite).length;
    const haditsNotesCount = haditsBookmarks.filter(b => b.notes && b.notes.trim().length > 0).length;

    // Hadits Action Handlers
    const handleToggleHaditsFavorite = async (item) => {
        const res = await toggleHaditsFavorite(item.kitab_slug, item.number);
        toast.success(res.is_favorite ? 'Hadits ditambahkan ke favorit ❤️' : 'Hadits dihapus dari favorit');
        loadHaditsBookmarks();
    };

    const handleDeleteHaditsBookmark = async (item) => {
        await removeHaditsBookmark(item.kitab_slug, item.number);
        toast.success(`Hadits ${item.kitab_name} #${item.number} dihapus dari penanda`);
        loadHaditsBookmarks();
    };

    const startEditingHaditsNotes = (key, currentNotes) => {
        setHaditsEditingNotes(prev => ({ ...prev, [key]: true }));
        setHaditsTempNotes(prev => ({ ...prev, [key]: currentNotes || '' }));
    };

    const cancelEditingHaditsNotes = (key) => {
        setHaditsEditingNotes(prev => ({ ...prev, [key]: false }));
    };

    const saveHaditsNotes = async (item) => {
        const key = `${item.kitab_slug}-${item.number}`;
        const notes = haditsTempNotes[key] || '';
        await updateHaditsNotes(item.kitab_slug, item.number, notes);
        setHaditsEditingNotes(prev => ({ ...prev, [key]: false }));
        toast.success('Catatan hadits berhasil disimpan ✨');
        loadHaditsBookmarks();
    };

    const handleCopyHadits = (item) => {
        const indo = getHaditsIndonesia(item);
        const text = `"${indo}"\n\n${item.arab}\n\n— Hadits ${item.kitab_name} No. ${item.number} (IndoQuran: https://indoquran.web.id/hadits/${item.kitab_slug}/${item.number})`;
        navigator.clipboard.writeText(text).then(() => {
            toast.success(`Hadits No. ${item.number} berhasil disalin!`);
        }).catch(() => {
            toast.error('Gagal menyalin hadits');
        });
    };

    // Share Hadith directly to WhatsApp only
    const handleShareHadits = (item) => {
        const indo = getHaditsIndonesia(item);
        const cleanIndonesia = indo ? indo.replace(/<[^>]+>/g, '').trim() : '';
        const shareText = `*Hadits ${item.kitab_name} No. ${item.number}*\n\n"${cleanIndonesia}"\n\n[${item.arab || ''}]\n\nBaca selengkapnya di IndoQuran:\nhttps://indoquran.web.id/hadits/${item.kitab_slug}/${item.number}`;
        const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    };

    return (
        <>
            <SEOHead 
                title={contentType === 'hadits' ? "Penanda Hadits Nabawi - IndoQuran" : "Penanda & Ayat Favorit - IndoQuran"}
                description={contentType === 'hadits' 
                    ? "Kelola hadits-hadits nabawi yang telah Anda tandai, favoritkan, dan catat faedah tadabbur di IndoQuran."
                    : "Kelola dan akses ayat-ayat Al-Quran yang telah Anda tandai, favorit, catatan tadabbur pribadi, serta riwayat bacaan terakhir di IndoQuran."
                }
                keywords="penanda hadits, bookmark hadits, hadits favorit, penanda quran, ayat favorit, simpan ayat al quran, bookmark quran, catatan tadabbur, indoquran penanda, bacaan terakhir"
                canonicalUrl="https://indoquran.web.id/penanda"
                noindex={true}
                robots="noindex, nofollow"
            />
            
            <div className="min-h-screen bg-gray-50 pb-20">
                {/* Header */}
                <div className="bg-white border-b border-gray-200">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                            <div>
                                <h1 className="text-2xl md:text-4xl font-bold text-gray-900 mb-2">
                                    {contentType === 'hadits' ? 'Penanda & Hadits Favorit' : 'Penanda & Ayat Favorit'}
                                </h1>
                                <p className="text-gray-600 text-sm md:text-base max-w-2xl">
                                    {contentType === 'hadits'
                                        ? 'Simpan hadits-hadits nabawi pilihan dari berbagai kitab induk, dengarkan bacaan lafazh Arab, dan catat faedah tadabbur Anda.'
                                        : 'Simpan ayat-ayat pilihan, buat catatan tadabbur, dan lanjutkan bacaan Al-Quran Anda kapan pun dengan mudah.'}
                                </p>
                            </div>

                            {/* Quick Action Buttons */}
                            <div className="flex flex-wrap gap-3">
                                {contentType === 'hadits' ? (
                                    <Link
                                        to="/hadits"
                                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-all shadow-2xs active:scale-95"
                                    >
                                        <IoBookOutline className="w-4 h-4 text-emerald-600" />
                                        <span>Jelajahi Hadits Nabawi</span>
                                    </Link>
                                ) : (
                                    <Link
                                        to="/surah"
                                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-all shadow-2xs active:scale-95"
                                    >
                                        <IoBookOutline className="w-4 h-4 text-green-600" />
                                        <span>Jelajahi Al-Quran</span>
                                    </Link>
                                )}
                                {!user && contentType === 'quran' && (
                                    <Link
                                        to="/masuk"
                                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-green-600 text-white font-semibold text-sm hover:bg-green-700 transition-all shadow-xs active:scale-95"
                                    >
                                        <IoSparkles className="w-4 h-4 text-yellow-300" />
                                        <span>Masuk untuk Sinkron</span>
                                    </Link>
                                )}
                            </div>
                        </div>

                        {/* Primary Content Switcher: Quran vs Hadits */}
                        <div className="inline-flex p-1.5 bg-gray-100/90 rounded-2xl border border-gray-200 mt-6 shadow-2xs">
                            <button
                                onClick={() => handleSwitchContentType('quran')}
                                className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                                    contentType === 'quran'
                                        ? 'bg-white text-emerald-800 shadow-xs border border-emerald-100'
                                        : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                <IoBookOutline className={`w-4 h-4 ${contentType === 'quran' ? 'text-emerald-600' : 'text-gray-500'}`} />
                                <span>Ayat Al-Quran</span>
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    contentType === 'quran' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                                }`}>
                                    {totalCount}
                                </span>
                            </button>
                            <button
                                onClick={() => handleSwitchContentType('hadits')}
                                className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                                    contentType === 'hadits'
                                        ? 'bg-white text-amber-900 shadow-xs border border-amber-200'
                                        : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                <IoBookmark className={`w-4 h-4 ${contentType === 'hadits' ? 'text-amber-600' : 'text-gray-500'}`} />
                                <span>Hadits Nabawi</span>
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    contentType === 'hadits' ? 'bg-amber-100 text-amber-900' : 'bg-gray-200 text-gray-700'
                                }`}>
                                    {totalHaditsCount}
                                </span>
                            </button>
                        </div>

                        {/* Quick Stats Grid */}
                        {contentType === 'hadits' ? (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-6">
                                <div 
                                    onClick={() => setHaditsActiveTab('semua')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        haditsActiveTab === 'semua' 
                                            ? 'bg-emerald-50/70 border-emerald-500 shadow-xs ring-1 ring-emerald-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Total Penanda</span>
                                        <IoBookmark className="w-5 h-5 text-emerald-600" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{totalHaditsCount}</p>
                                    <span className="text-[11px] text-gray-500">Hadits ditandai</span>
                                </div>

                                <div 
                                    onClick={() => setHaditsActiveTab('favorit')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        haditsActiveTab === 'favorit' 
                                            ? 'bg-rose-50/70 border-rose-500 shadow-xs ring-1 ring-rose-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Hadits Favorit</span>
                                        <IoHeart className="w-5 h-5 text-rose-500" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{haditsFavoritesCount}</p>
                                    <span className="text-[11px] text-gray-500">Sering dibaca</span>
                                </div>

                                <div 
                                    onClick={() => setHaditsActiveTab('catatan')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        haditsActiveTab === 'catatan' 
                                            ? 'bg-amber-50/70 border-amber-500 shadow-xs ring-1 ring-amber-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Catatan Faidah</span>
                                        <IoPencilOutline className="w-5 h-5 text-amber-500" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{haditsNotesCount}</p>
                                    <span className="text-[11px] text-gray-500">Tadabbur hadits</span>
                                </div>

                                <div 
                                    className="p-4 rounded-2xl border bg-gray-50/80 border-gray-200"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Kitab Ditandai</span>
                                        <IoBookOutline className="w-5 h-5 text-teal-600" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{availableKitabs.length}</p>
                                    <span className="text-[11px] text-gray-500">Kitab rujukan</span>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-8">
                                <div 
                                    onClick={() => setActiveTab('semua')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        activeTab === 'semua' 
                                            ? 'bg-green-50/70 border-green-500 shadow-xs ring-1 ring-green-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Total Penanda</span>
                                        <IoBookmark className="w-5 h-5 text-green-600" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{totalCount}</p>
                                    <span className="text-[11px] text-gray-500">Ayat ditandai</span>
                                </div>

                                <div 
                                    onClick={() => setActiveTab('favorit')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        activeTab === 'favorit' 
                                            ? 'bg-rose-50/70 border-rose-500 shadow-xs ring-1 ring-rose-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Ayat Favorit</span>
                                        <IoHeart className="w-5 h-5 text-rose-500" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{favoritesCount}</p>
                                    <span className="text-[11px] text-gray-500">Sering dibaca</span>
                                </div>

                                <div 
                                    onClick={() => setActiveTab('catatan')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        activeTab === 'catatan' 
                                            ? 'bg-amber-50/70 border-amber-500 shadow-xs ring-1 ring-amber-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Catatan Ayat</span>
                                        <IoPencilOutline className="w-5 h-5 text-amber-500" />
                                    </div>
                                    <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{notesCount}</p>
                                    <span className="text-[11px] text-gray-500">Tadabbur & Refleksi</span>
                                </div>

                                <div 
                                    onClick={() => setActiveTab('terakhir')}
                                    className={`p-4 rounded-2xl cursor-pointer transition-all border ${
                                        activeTab === 'terakhir' 
                                            ? 'bg-blue-50/70 border-blue-500 shadow-xs ring-1 ring-blue-500' 
                                            : 'bg-gray-50/80 border-gray-200 hover:bg-gray-100/80'
                                    }`}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-medium text-gray-500">Terakhir Baca</span>
                                        <IoTimeOutline className="w-5 h-5 text-blue-500" />
                                    </div>
                                    <p className="text-lg sm:text-xl font-bold text-gray-900 mt-2 truncate">
                                        {lastRead?.surah?.name_latin || lastRead?.surah?.name_indonesian || (lastRead ? `Surah ${lastRead.surah_number}` : 'Belum Ada')}
                                    </p>
                                    <span className="text-[11px] text-gray-500">
                                        {lastRead ? `Ayat ke-${lastRead.ayah_number || 1}` : 'Mulai baca sekarang'}
                                    </span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Main Content Area */}
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2 relative z-20">
                    {/* Guest Sync Banner */}
                    {!user && contentType === 'quran' && (
                        <div className="mb-6 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                                <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700 flex-shrink-0 mt-0.5">
                                    <IoSparkles className="w-5 h-5" />
                                </div>
                                <div>
                                    <h4 className="font-semibold text-gray-900 text-sm sm:text-base">
                                        Penanda tersimpan di perangkat ini (Lokal)
                                    </h4>
                                    <p className="text-xs sm:text-sm text-gray-600 mt-0.5">
                                        Masuk atau daftar akun gratis agar ayat yang ditandai tersinkronisasi otomatis di ponsel, tablet, dan laptop Anda.
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2.5 self-end sm:self-center flex-shrink-0">
                                <Link
                                    to="/masuk"
                                    className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-amber-600 text-white hover:bg-amber-700 transition-colors shadow-sm"
                                >
                                    Masuk Akun
                                </Link>
                                <Link
                                    to="/daftar"
                                    className="px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 transition-colors"
                                >
                                    Daftar Gratis
                                </Link>
                            </div>
                        </div>
                    )}

                    {/* Hadits Content vs Quran Content */}
                    {contentType === 'hadits' ? (
                        <div>
                            {/* Navigation Tabs Bar for Hadits */}
                            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-2 sm:p-3 mb-6">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    {/* Tab Buttons */}
                                    <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                                        <button
                                            onClick={() => setHaditsActiveTab('semua')}
                                            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                                haditsActiveTab === 'semua'
                                                    ? 'bg-emerald-600 text-white shadow-sm'
                                                    : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                        >
                                            <IoBookmark className="w-4 h-4" />
                                            <span>Semua Hadits</span>
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                haditsActiveTab === 'semua' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                            }`}>
                                                {totalHaditsCount}
                                            </span>
                                        </button>

                                        <button
                                            onClick={() => setHaditsActiveTab('favorit')}
                                            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                                haditsActiveTab === 'favorit'
                                                    ? 'bg-rose-600 text-white shadow-sm'
                                                    : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                        >
                                            <IoHeart className="w-4 h-4" />
                                            <span>Hadits Favorit</span>
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                haditsActiveTab === 'favorit' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                            }`}>
                                                {haditsFavoritesCount}
                                            </span>
                                        </button>

                                        <button
                                            onClick={() => setHaditsActiveTab('catatan')}
                                            className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                                haditsActiveTab === 'catatan'
                                                    ? 'bg-amber-600 text-white shadow-sm'
                                                    : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                        >
                                            <IoDocumentTextOutline className="w-4 h-4" />
                                            <span>Catatan Faidah</span>
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                haditsActiveTab === 'catatan' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                            }`}>
                                                {haditsNotesCount}
                                            </span>
                                        </button>
                                    </div>

                                    {/* Sort Option */}
                                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                                        <span className="text-xs text-gray-500 hidden md:inline">Urutan:</span>
                                        <select
                                            value={haditsSortBy}
                                            onChange={(e) => setHaditsSortBy(e.target.value)}
                                            className="text-xs bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-gray-700 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none"
                                        >
                                            <option value="recent">Terbaru Ditandai</option>
                                            <option value="number">Nomor Hadits Terkecil</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Search & Kitab Filter Bar */}
                                <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                    <div className="relative sm:col-span-8">
                                        <IoSearchOutline className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                                        <input
                                            type="text"
                                            placeholder="Cari teks Arab, terjemahan, catatan, atau nomor hadits..."
                                            value={haditsSearchTerm}
                                            onChange={(e) => setHaditsSearchTerm(e.target.value)}
                                            className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none bg-gray-50/50"
                                        />
                                        {haditsSearchTerm && (
                                            <button
                                                onClick={() => setHaditsSearchTerm('')}
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                                            >
                                                <IoCloseOutline className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>

                                    <div className="sm:col-span-4">
                                        <select
                                            value={selectedKitabFilter}
                                            onChange={(e) => setSelectedKitabFilter(e.target.value)}
                                            className="w-full py-2 px-3 text-xs sm:text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none bg-gray-50/50 text-gray-700"
                                        >
                                            <option value="all">Semua Kitab ({availableKitabs.length})</option>
                                            {availableKitabs.map(k => (
                                                <option key={`opt-kitab-${k.slug}`} value={k.slug}>
                                                    {k.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {/* Hadits List or Empty State */}
                            {filteredHaditsBookmarks.length === 0 ? (
                                <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-12 sm:p-16 text-center">
                                    <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                                        <IoBookmarkOutline className="w-8 h-8" />
                                    </div>

                                    <h3 className="text-gray-900 font-bold text-lg sm:text-xl mb-2">
                                        {haditsSearchTerm ? 'Hadits Tidak Ditemukan' :
                                         haditsActiveTab === 'favorit' ? 'Belum Ada Hadits Favorit' :
                                         haditsActiveTab === 'catatan' ? 'Belum Ada Catatan Hadits' :
                                         'Belum Ada Hadits Ditandai'}
                                    </h3>

                                    <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
                                        {haditsSearchTerm ? `Tidak ditemukan hadits yang cocok dengan kata kunci "${haditsSearchTerm}".` :
                                         haditsActiveTab === 'favorit' ? 'Tandai hadits sebagai favorit dengan menekan ikon hati pada hadits yang Anda simpan.' :
                                         haditsActiveTab === 'catatan' ? 'Tambahkan catatan faidah atau refleksi pada hadits yang Anda tandai.' :
                                         'Buka katalog hadits dan klik tombol penanda pada hadits yang ingin Anda simpan atau pelajari kembali.'}
                                    </p>

                                    {haditsSearchTerm ? (
                                        <button
                                            onClick={() => { setHaditsSearchTerm(''); setSelectedKitabFilter('all'); }}
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-medium text-sm hover:bg-gray-200 transition-colors"
                                        >
                                            <span>Reset Filter & Pencarian</span>
                                        </button>
                                    ) : (
                                        <Link
                                            to="/hadits"
                                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition-colors shadow-sm"
                                        >
                                            <IoBookOutline className="w-4 h-4" />
                                            <span>Jelajahi Hadits Nabawi</span>
                                        </Link>
                                    )}
                                </div>
                            ) : (
                                /* Grouped Bookmarks by Kitab List */
                                <div className="space-y-6">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 px-1">
                                        <div className="flex items-center gap-2">
                                            <span>Menampilkan <strong>{filteredHaditsBookmarks.length}</strong> hadits ditandai dari <strong>{groupedHadits.length}</strong> kitab</span>
                                            {haditsSearchTerm && <span className="font-medium text-emerald-700">(Pencarian: "{haditsSearchTerm}")</span>}
                                        </div>
                                        {groupedHadits.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={toggleAllKitabs}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-emerald-700 hover:border-emerald-300 transition-colors shadow-2xs font-medium text-xs cursor-pointer"
                                            >
                                                {isAllKitabsExpanded ? (
                                                    <>
                                                        <IoChevronUp className="w-3.5 h-3.5 text-gray-500" />
                                                        <span>Tutup Semua Kitab</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <IoChevronDown className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span>Buka Semua Kitab</span>
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {groupedHadits.map((group) => {
                                        const isExpanded = Boolean(expandedKitabs[group.kitab_slug]);

                                        return (
                                            <div
                                                key={`kitab-group-${group.kitab_slug}`}
                                                className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden transition-all duration-200"
                                            >
                                                {/* Kitab Group Header */}
                                                <div
                                                    onClick={() => toggleKitabExpanded(group.kitab_slug)}
                                                    className={`px-5 py-4 bg-gradient-to-r from-emerald-50/70 via-teal-50/40 to-white cursor-pointer flex items-center justify-between hover:bg-emerald-100/50 transition-colors select-none ${
                                                        isExpanded ? 'border-b border-emerald-100' : ''
                                                    }`}
                                                    role="button"
                                                    tabIndex={0}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            toggleKitabExpanded(group.kitab_slug);
                                                        }
                                                    }}
                                                >
                                                    <div className="flex items-center gap-3.5">
                                                        <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white font-bold text-sm flex items-center justify-center shadow-sm">
                                                            <IoBookOutline className="w-5 h-5" />
                                                        </div>
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <h2 className="font-bold text-gray-900 text-base sm:text-lg">
                                                                    Kitab {group.kitab_name}
                                                                </h2>
                                                                {group.kitab_arab && (
                                                                    <span className="font-arabic text-emerald-700 text-lg hidden sm:inline">
                                                                        {group.kitab_arab}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-2 text-xs text-gray-500 mt-1">
                                                                <span className="font-medium text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                                                                    {group.items.length} hadits ditandai
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2 sm:gap-3">
                                                        <Link
                                                            to={`/hadits/${group.kitab_slug}`}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-100/80 px-3 py-1.5 rounded-lg hover:bg-emerald-200 transition-colors"
                                                        >
                                                            <span>Buka Kitab</span>
                                                            <IoArrowForward className="w-3.5 h-3.5" />
                                                        </Link>
                                                        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                                                            isExpanded 
                                                                ? 'bg-emerald-600 text-white shadow-sm' 
                                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100'
                                                        }`}>
                                                            <span>{isExpanded ? `Sembunyikan (${group.items.length})` : `Tampilkan (${group.items.length})`}</span>
                                                            {isExpanded ? (
                                                                <IoChevronUp className="w-4 h-4" />
                                                            ) : (
                                                                <IoChevronDown className="w-4 h-4" />
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Hadits Items in Kitab */}
                                                {isExpanded && (
                                                    <div className="divide-y divide-gray-100">
                                                        {group.items.map((item) => {
                                                            const itemKey = `${item.kitab_slug}-${item.number}`;
                                                            const isPlayingThis = haditsSpeech.activeId === (item.id || itemKey);
                                                            const isFav = Boolean(item.is_favorite);
                                                            const isEditingThisNote = haditsEditingNotes[itemKey];
                                                            const hasNotes = Boolean(item.notes && item.notes.trim().length > 0);

                                                            return (
                                                                <div
                                                                    key={`hadits-bm-${item.id || itemKey}`}
                                                                    className="p-5 sm:p-6 hover:bg-gray-50/80 transition-colors"
                                                                >
                                                                    {/* Top Badge & Action Bar */}
                                                                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                                                        <div className="flex items-center gap-2">
                                                                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100/80 text-emerald-800 font-semibold text-xs border border-emerald-200">
                                                                                <IoBookmark className="w-3.5 h-3.5 text-emerald-600" />
                                                                                <span>Hadits #{item.number}</span>
                                                                            </span>
                                                                            <span className="text-xs text-gray-500 font-medium">
                                                                                {item.kitab_name}
                                                                            </span>
                                                                            {isFav && (
                                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-medium text-xs">
                                                                                    <IoHeart className="w-3 h-3 text-rose-500" />
                                                                                    <span>Favorit</span>
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        {/* Action Buttons Bar */}
                                                                        <div className="flex items-center gap-1 sm:gap-2">
                                                                            {/* Audio Speech Button */}
                                                                            {haditsSpeech.isSupported && (
                                                                                <button
                                                                                    onClick={() => {
                                                                                        const activeKey = item.id || itemKey;
                                                                                        if (haditsSpeech.activeId === activeKey) {
                                                                                            if (haditsSpeech.isPlaying) haditsSpeech.pause();
                                                                                            else haditsSpeech.resume();
                                                                                        } else {
                                                                                            haditsSpeech.play(activeKey, item.arab);
                                                                                        }
                                                                                    }}
                                                                                    className={`p-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
                                                                                        isPlayingThis
                                                                                            ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300'
                                                                                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                                                                    }`}
                                                                                    title="Dengarkan Lafazh Arab (Speech Synthesis)"
                                                                                >
                                                                                    {isPlayingThis && haditsSpeech.isPlaying ? (
                                                                                        <IoPauseCircle className="w-5 h-5 text-white" />
                                                                                    ) : (
                                                                                        <IoPlayCircle className="w-5 h-5 text-emerald-600" />
                                                                                    )}
                                                                                    <span className="hidden md:inline">
                                                                                        {isPlayingThis && haditsSpeech.isPlaying ? 'Jeda Audio' : 'Putar Audio'}
                                                                                    </span>
                                                                                </button>
                                                                            )}

                                                                            {/* Open in Reader */}
                                                                            <Link
                                                                                to={`/hadits/${item.kitab_slug}/${item.number}`}
                                                                                className="p-2 rounded-xl text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors flex items-center gap-1.5"
                                                                                title="Buka halaman baca hadits ini"
                                                                            >
                                                                                <IoBookOutline className="w-4 h-4 text-gray-600" />
                                                                                <span className="hidden md:inline">Buka Hadits</span>
                                                                            </Link>

                                                                            {/* Toggle Favorite */}
                                                                            <button
                                                                                onClick={() => handleToggleHaditsFavorite(item)}
                                                                                className={`p-2 rounded-xl transition-colors ${
                                                                                    isFav
                                                                                        ? 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                                                                                        : 'text-gray-400 hover:text-rose-600 hover:bg-rose-50'
                                                                                }`}
                                                                                title={isFav ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                                                                            >
                                                                                {isFav ? (
                                                                                    <IoHeart className="w-5 h-5" />
                                                                                ) : (
                                                                                    <IoHeartOutline className="w-5 h-5" />
                                                                                )}
                                                                            </button>

                                                                            {/* Copy Hadits */}
                                                                            <button
                                                                                onClick={() => handleCopyHadits(item)}
                                                                                className="p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                                                                                title="Salin hadits"
                                                                            >
                                                                                <IoCopyOutline className="w-4 h-4" />
                                                                            </button>

                                                                            {/* Share Hadits to WhatsApp */}
                                                                            <button
                                                                                onClick={() => handleShareHadits(item)}
                                                                                className="p-2 rounded-xl text-green-600 hover:text-green-700 hover:bg-green-50 transition-colors"
                                                                                title="Bagikan ke WhatsApp"
                                                                            >
                                                                                <IoLogoWhatsapp className="w-4 h-4 text-green-600" />
                                                                            </button>

                                                                            {/* Delete Bookmark */}
                                                                            <button
                                                                                onClick={() => handleDeleteHaditsBookmark(item)}
                                                                                className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                                                                title="Hapus dari penanda hadits"
                                                                            >
                                                                                <IoTrashOutline className="w-4 h-4" />
                                                                            </button>
                                                                        </div>
                                                                    </div>

                                                                    {/* Audio Player Bar if active */}
                                                                    <HaditsAudioPlayer
                                                                        haditsId={item.id || itemKey}
                                                                        speech={haditsSpeech}
                                                                        className="mb-4"
                                                                    />

                                                                    {/* Arabic Text Display */}
                                                                    {item.arab && (
                                                                        <div className="mb-4 p-4 sm:p-5 bg-gradient-to-r from-gray-50/90 to-emerald-50/30 rounded-2xl border border-gray-100">
                                                                            <p
                                                                                className="text-right text-2xl sm:text-3xl leading-loose font-arabic text-gray-900 select-text"
                                                                                dir="rtl"
                                                                            >
                                                                                {item.arab}
                                                                            </p>
                                                                        </div>
                                                                    )}

                                                                    {/* Indonesian Translation */}
                                                                    {loadingIndo[itemKey] ? (
                                                                        <div className="mb-4 p-4 bg-emerald-50/40 rounded-2xl border border-emerald-100/70 animate-pulse">
                                                                            <div className="flex items-center gap-2 mb-2.5">
                                                                                <div className="w-2.5 h-2.5 bg-emerald-300 rounded-full"></div>
                                                                                <div className="h-3 bg-emerald-200/80 rounded w-44"></div>
                                                                            </div>
                                                                            <div className="space-y-2">
                                                                                <div className="h-3.5 bg-gray-200/80 rounded w-full"></div>
                                                                                <div className="h-3.5 bg-gray-200/80 rounded w-11/12"></div>
                                                                                <div className="h-3.5 bg-gray-200/80 rounded w-4/5"></div>
                                                                            </div>
                                                                        </div>
                                                                    ) : getHaditsIndonesia(item) ? (
                                                                        <div className="mb-4">
                                                                            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 mb-1.5 flex items-center gap-1.5">
                                                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
                                                                                <span>Terjemahan Bahasa Indonesia:</span>
                                                                            </div>
                                                                            {formatHaditsTranslation(getHaditsIndonesia(item))}
                                                                        </div>
                                                                    ) : (
                                                                        <div className="mb-4 p-3.5 bg-amber-50/70 rounded-xl border border-amber-200/80 flex items-center justify-between gap-3 text-xs text-amber-900">
                                                                            <div className="flex items-center gap-2 min-w-0">
                                                                                <span className="text-base flex-shrink-0">📖</span>
                                                                                <span className="truncate">Terjemahan Bahasa Indonesia belum dimuat.</span>
                                                                            </div>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => hydrateSingleHadits(item)}
                                                                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold transition-colors flex-shrink-0 cursor-pointer shadow-2xs"
                                                                            >
                                                                                Muat Terjemahan
                                                                            </button>
                                                                        </div>
                                                                    )}

                                                                    {/* Hadith Explanation / Penjelasan (Show / Hide, default hidden - only shown if penjelasan is not empty) */}
                                                                    {hasPenjelasanContent(item.penjelasan || fetchedPenjelasan[itemKey]) && (
                                                                        <div className="mb-4 pt-3 border-t border-gray-100">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => toggleHaditsPenjelasan(itemKey, item)}
                                                                                className="inline-flex items-center space-x-2 text-xs font-semibold px-3 py-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-all cursor-pointer"
                                                                                aria-expanded={Boolean(expandedHaditsPenjelasan[itemKey])}
                                                                            >
                                                                                <IoBookOutline className="w-4 h-4 text-emerald-600" />
                                                                                <span>
                                                                                    {expandedHaditsPenjelasan[itemKey]
                                                                                        ? 'Sembunyikan Penjelasan'
                                                                                        : 'Lihat Penjelasan / Syarah Hadits'}
                                                                                </span>
                                                                                {expandedHaditsPenjelasan[itemKey] ? (
                                                                                    <IoChevronUp className="w-3.5 h-3.5 text-emerald-600" />
                                                                                ) : (
                                                                                    <IoChevronDown className="w-3.5 h-3.5 text-emerald-600" />
                                                                                )}
                                                                            </button>

                                                                            {expandedHaditsPenjelasan[itemKey] && (
                                                                                <div className="mt-3 p-4 sm:p-5 rounded-xl bg-emerald-50/20 border border-emerald-100/80 text-gray-800 text-sm leading-relaxed shadow-2xs transition-all">
                                                                                    <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-emerald-800 mb-3 pb-2 border-b border-emerald-100">
                                                                                        <IoSparkles className="w-4 h-4 text-emerald-600" />
                                                                                        <span>Penjelasan &amp; Pelajaran Hadits</span>
                                                                                    </div>
                                                                                    <div
                                                                                        className="hadits-penjelasan-content text-gray-700 leading-relaxed text-xs sm:text-sm"
                                                                                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(item.penjelasan || fetchedPenjelasan[itemKey]) }}
                                                                                    />
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )}

                                                                    {/* Notes Tadabbur Section */}
                                                                    <div className="mt-4 pt-3 border-t border-gray-100">
                                                                        <div className="flex items-center justify-between mb-2">
                                                                            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                                                                                <IoPencilOutline className="w-3.5 h-3.5 text-amber-600" />
                                                                                <span>Catatan Faidah & Tadabbur:</span>
                                                                            </div>

                                                                            {!isEditingThisNote && (
                                                                                <button
                                                                                    onClick={() => startEditingHaditsNotes(itemKey, item.notes)}
                                                                                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                                                                                >
                                                                                    <IoPencilOutline className="w-3.5 h-3.5" />
                                                                                    <span>{hasNotes ? 'Edit Catatan' : '+ Tambah Catatan'}</span>
                                                                                </button>
                                                                            )}
                                                                        </div>

                                                                        {isEditingThisNote ? (
                                                                            <div className="space-y-2.5 bg-amber-50/40 p-3.5 rounded-2xl border border-amber-200/80">
                                                                                <textarea
                                                                                    value={haditsTempNotes[itemKey] || ''}
                                                                                    onChange={(e) => setHaditsTempNotes(prev => ({ ...prev, [itemKey]: e.target.value }))}
                                                                                    placeholder="Tuliskan pelajaran berharga, faidah hadits, atau doa yang terkait..."
                                                                                    className="w-full p-3 text-xs sm:text-sm border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none resize-none bg-white"
                                                                                    rows={3}
                                                                                    maxLength={1000}
                                                                                />
                                                                                <div className="flex items-center justify-between">
                                                                                    <span className="text-[11px] text-gray-400">
                                                                                        Maksimal 1000 karakter
                                                                                    </span>
                                                                                    <div className="flex items-center gap-2">
                                                                                        <button
                                                                                            onClick={() => cancelEditingHaditsNotes(itemKey)}
                                                                                            className="px-3 py-1.5 text-xs rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
                                                                                        >
                                                                                            Batal
                                                                                        </button>
                                                                                        <button
                                                                                            onClick={() => saveHaditsNotes(item)}
                                                                                            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-xs"
                                                                                        >
                                                                                            Simpan
                                                                                        </button>
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        ) : hasNotes ? (
                                                                            <div className="p-3.5 bg-gradient-to-r from-amber-50/80 to-yellow-50/40 border-l-4 border-amber-400 rounded-xl text-xs sm:text-sm text-gray-800">
                                                                                <p className="whitespace-pre-wrap">{item.notes}</p>
                                                                            </div>
                                                                        ) : (
                                                                            <p className="text-xs text-gray-400 italic">
                                                                                Belum ada catatan untuk hadits ini. Klik "+ Tambah Catatan" untuk menulis faedah Anda.
                                                                            </p>
                                                                        )}
                                                                    </div>

                                                                    {/* Timestamp */}
                                                                    {item.created_at && (
                                                                        <div className="mt-3 text-[11px] text-gray-400 flex items-center gap-1">
                                                                            <IoTimeOutline className="w-3 h-3" />
                                                                            <span>
                                                                                Ditandai pada: {new Date(item.created_at).toLocaleDateString('id-ID', {
                                                                                    year: 'numeric',
                                                                                    month: 'long',
                                                                                    day: 'numeric'
                                                                                })}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Navigation Tabs Bar */}
                            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-2 sm:p-3 mb-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            {/* Tab Buttons */}
                            <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                                <button
                                    onClick={() => setActiveTab('semua')}
                                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                        activeTab === 'semua'
                                            ? 'bg-emerald-600 text-white shadow-sm'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    <IoBookmark className="w-4 h-4" />
                                    <span>Semua Penanda</span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        activeTab === 'semua' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                    }`}>
                                        {totalCount}
                                    </span>
                                </button>

                                <button
                                    onClick={() => setActiveTab('favorit')}
                                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                        activeTab === 'favorit'
                                            ? 'bg-rose-600 text-white shadow-sm'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    <IoHeart className="w-4 h-4" />
                                    <span>Ayat Favorit</span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        activeTab === 'favorit' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                    }`}>
                                        {favoritesCount}
                                    </span>
                                </button>

                                <button
                                    onClick={() => setActiveTab('catatan')}
                                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                        activeTab === 'catatan'
                                            ? 'bg-amber-600 text-white shadow-sm'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    <IoDocumentTextOutline className="w-4 h-4" />
                                    <span>Catatan Tadabbur</span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        activeTab === 'catatan' ? 'bg-white/25 text-white' : 'bg-gray-200 text-gray-700'
                                    }`}>
                                        {notesCount}
                                    </span>
                                </button>

                                <button
                                    onClick={() => setActiveTab('terakhir')}
                                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap ${
                                        activeTab === 'terakhir'
                                            ? 'bg-blue-600 text-white shadow-sm'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    <IoTimeOutline className="w-4 h-4" />
                                    <span>Terakhir Dibaca</span>
                                </button>
                            </div>

                            {/* Sort Option (when not in last-read tab) */}
                            {activeTab !== 'terakhir' && (
                                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                                    <span className="text-xs text-gray-500 hidden md:inline">Urutan:</span>
                                    <select
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                        className="text-xs bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-gray-700 focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none"
                                    >
                                        <option value="mushaf">Urutan Mushaf (Surah 1 - 114)</option>
                                        <option value="recent">Terbaru Ditandai</option>
                                    </select>
                                </div>
                            )}
                        </div>

                        {/* Search & Surah Filter Bar (when not in last-read tab) */}
                        {activeTab !== 'terakhir' && (
                            <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                <div className="relative sm:col-span-8">
                                    <IoSearchOutline className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                                    <input
                                        type="text"
                                        placeholder="Cari ayat, arti terjemahan, atau catatan..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none bg-gray-50/50"
                                    />
                                    {searchTerm && (
                                        <button
                                            onClick={() => setSearchTerm('')}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                                        >
                                            <IoCloseOutline className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>

                                <div className="sm:col-span-4">
                                    <select
                                        value={selectedSurahFilter}
                                        onChange={(e) => setSelectedSurahFilter(e.target.value)}
                                        className="w-full py-2 px-3 text-xs sm:text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none bg-gray-50/50 text-gray-700"
                                    >
                                        <option value="all">Semua Surah ({availableSurahs.length})</option>
                                        {availableSurahs.map(s => (
                                            <option key={`opt-${s.number}`} value={s.number}>
                                                Surah {s.number}. {s.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Content Section */}
                    {loading ? (
                        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-16 text-center">
                            <LoadingSpinner size="lg" />
                            <p className="mt-4 text-sm text-gray-500">Memuat penanda bacaan Anda...</p>
                        </div>
                    ) : activeTab === 'terakhir' ? (
                        /* Terakhir Dibaca (Last Read) Tab View */
                        <div className="space-y-6">
                            <KhatamTrackerCard />
                            {lastRead ? (
                                <div className="bg-white rounded-3xl shadow-sm border border-blue-100 overflow-hidden">
                                    <div className="bg-gradient-to-r from-blue-600 to-indigo-700 px-6 py-6 text-white">
                                        <div className="flex items-center justify-between">
                                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 text-xs font-semibold">
                                                <IoTimeOutline className="w-4 h-4" />
                                                <span>Riwayat Bacaan Terakhir</span>
                                            </div>
                                            {lastRead.last_read_at && (
                                                <span className="text-xs text-blue-100">
                                                    {new Date(lastRead.last_read_at).toLocaleDateString('id-ID', {
                                                        weekday: 'long',
                                                        year: 'numeric',
                                                        month: 'long',
                                                        day: 'numeric'
                                                    })}
                                                </span>
                                            )}
                                        </div>

                                        <div className="mt-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                            <div>
                                                <h3 className="text-2xl sm:text-3xl font-bold">
                                                    {lastRead.surah?.name_latin || lastRead.surah?.name_indonesian || `Surah ${lastRead.surah_number}`}
                                                </h3>
                                                <p className="text-blue-100 text-sm mt-1">
                                                    {lastRead.surah?.name_arabic} • Ayat {lastRead.ayah_number || 1} {lastRead.surah?.total_ayahs ? `dari ${lastRead.surah.total_ayahs} ayat` : ''}
                                                </p>
                                            </div>

                                            <button
                                                onClick={() => navigate(`/surah/${lastRead.surah_number || 1}/${lastRead.ayah_number || 1}`)}
                                                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-blue-700 font-bold text-sm hover:bg-blue-50 transition-all shadow-md active:scale-95 flex-shrink-0"
                                            >
                                                <span>Lanjutkan Membaca</span>
                                                <IoArrowForward className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="p-6 bg-blue-50/40">
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                                            <div className="bg-white p-4 rounded-xl border border-blue-100 shadow-sm">
                                                <span className="text-xs text-gray-500">Nomor Surah</span>
                                                <p className="text-xl font-bold text-gray-800 mt-1">{lastRead.surah_number || 1}</p>
                                            </div>
                                            <div className="bg-white p-4 rounded-xl border border-blue-100 shadow-sm">
                                                <span className="text-xs text-gray-500">Posisi Terakhir</span>
                                                <p className="text-xl font-bold text-blue-600 mt-1">Ayat {lastRead.ayah_number || 1}</p>
                                            </div>
                                            <div className="bg-white p-4 rounded-xl border border-blue-100 shadow-sm">
                                                <span className="text-xs text-gray-500">Tempat Turun</span>
                                                <p className="text-xl font-bold text-gray-800 mt-1">
                                                    {lastRead.surah?.revelation_place === 'Madinah' ? 'Madaniyah' : 'Makkiyah'}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="mt-6 flex items-center justify-between text-xs text-gray-500">
                                            <span>💡 Progres membaca otomatis diperbarui saat Anda membaca surah di IndoQuran.</span>
                                            <Link to={`/surah/${lastRead.surah_number || 1}`} className="text-blue-600 hover:underline font-medium">
                                                Buka Surah Penuh →
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-12 text-center">
                                    <div className="w-16 h-16 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
                                        <IoTimeOutline className="w-8 h-8" />
                                    </div>
                                    <h3 className="text-lg font-bold text-gray-900 mb-1">Belum Ada Riwayat Bacaan</h3>
                                    <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
                                        Mulai membaca surah Al-Quran sekarang, dan posisi ayat terakhir Anda akan otomatis tersimpan di sini.
                                    </p>
                                    <button
                                        onClick={() => navigate('/surah/1')}
                                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition-colors shadow-sm"
                                    >
                                        <IoBookOutline className="w-4 h-4" />
                                        <span>Mulai dari Surah Al-Fatihah</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : filteredBookmarks.length === 0 ? (
                        /* Empty State */
                        <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-12 text-center">
                            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                                {activeTab === 'favorit' ? (
                                    <IoHeartOutline className="w-8 h-8 text-rose-500" />
                                ) : activeTab === 'catatan' ? (
                                    <IoDocumentTextOutline className="w-8 h-8 text-amber-500" />
                                ) : (
                                    <IoBookmarkOutline className="w-8 h-8 text-emerald-600" />
                                )}
                            </div>

                            <h3 className="text-lg font-bold text-gray-900 mb-1">
                                {searchTerm ? 'Tidak ada hasil pencarian' :
                                 activeTab === 'favorit' ? 'Belum Ada Ayat Favorit' :
                                 activeTab === 'catatan' ? 'Belum Ada Catatan Tadabbur' :
                                 'Belum Ada Penanda Tersimpan'}
                            </h3>

                            <p className="text-gray-500 text-sm max-w-md mx-auto mb-6">
                                {searchTerm ? `Tidak ditemukan penanda yang cocok dengan kata kunci "${searchTerm}".` :
                                 activeTab === 'favorit' ? 'Tandai ayat sebagai favorit dengan menekan ikon hati pada ayat di Al-Quran.' :
                                 activeTab === 'catatan' ? 'Tambahkan catatan atau refleksi tadabbur pada setiap ayat yang Anda tandai.' :
                                 'Mulai membaca Al-Quran dan tandai ayat-ayat penting untuk dibaca kembali.'}
                            </p>

                            {searchTerm ? (
                                <button
                                    onClick={() => { setSearchTerm(''); setSelectedSurahFilter('all'); }}
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-medium text-sm hover:bg-gray-200 transition-colors"
                                >
                                    <span>Reset Filter & Pencarian</span>
                                </button>
                            ) : (
                                <div className="flex flex-wrap justify-center gap-3">
                                    <button
                                        onClick={() => navigate('/surah')}
                                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition-colors shadow-sm"
                                    >
                                        <IoBookOutline className="w-4 h-4" />
                                        <span>Buka Daftar Surah</span>
                                    </button>
                                    <button
                                        onClick={() => navigate('/cari')}
                                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-medium text-sm hover:bg-gray-200 transition-colors"
                                    >
                                        <IoSearchOutline className="w-4 h-4" />
                                        <span>Cari Ayat Al-Quran</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        /* Grouped Bookmarks by Surah List */
                        <div className="space-y-6">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 px-1">
                                <div className="flex items-center gap-2">
                                    <span>Menampilkan <strong>{filteredBookmarks.length}</strong> ayat ditandai dari <strong>{groupedBookmarks.length}</strong> surah</span>
                                    {searchTerm && <span className="font-medium text-emerald-700">(Pencarian: "{searchTerm}")</span>}
                                </div>
                                {groupedBookmarks.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={toggleAllSurahs}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-emerald-700 hover:border-emerald-300 transition-colors shadow-2xs font-medium text-xs cursor-pointer"
                                    >
                                        {isAllExpanded ? (
                                            <>
                                                <IoChevronUp className="w-3.5 h-3.5 text-gray-500" />
                                                <span>Tutup Semua Surah</span>
                                            </>
                                        ) : (
                                            <>
                                                <IoChevronDown className="w-3.5 h-3.5 text-emerald-600" />
                                                <span>Buka Semua Surah</span>
                                            </>
                                        )}
                                    </button>
                                )}
                            </div>

                            {groupedBookmarks.map((group) => {
                                const isExpanded = Boolean(expandedSurahs[group.surah_number]);
                                
                                return (
                                    <div 
                                        key={`group-${group.surah_number}`}
                                        className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden transition-all duration-200"
                                    >
                                        {/* Surah Group Header */}
                                        <div 
                                            onClick={() => toggleSurahExpanded(group.surah_number)}
                                            className={`px-5 py-4 bg-gradient-to-r from-emerald-50/70 via-teal-50/40 to-white cursor-pointer flex items-center justify-between hover:bg-emerald-100/50 transition-colors select-none ${
                                                isExpanded ? 'border-b border-emerald-100' : ''
                                            }`}
                                            role="button"
                                            tabIndex={0}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    toggleSurahExpanded(group.surah_number);
                                                }
                                            }}
                                        >
                                            <div className="flex items-center gap-3.5">
                                                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shadow-sm">
                                                    {group.surah_number}
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <h2 className="font-bold text-gray-900 text-base sm:text-lg">
                                                            Surah {group.surah_name}
                                                        </h2>
                                                        {group.surah_arabic && (
                                                            <span className="font-arabic text-emerald-700 text-lg hidden sm:inline">
                                                                {group.surah_arabic}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs text-gray-500 mt-1">
                                                        <span className="font-medium text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">
                                                            {group.ayahs.length} ayat ditandai
                                                        </span>
                                                        {group.revelation_place && (
                                                            <>
                                                                <span>•</span>
                                                                <span>{group.revelation_place === 'Madinah' ? 'Madaniyah' : 'Makkiyah'}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 sm:gap-3">
                                                <Link
                                                    to={`/surah/${group.surah_number}`}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-100/80 px-3 py-1.5 rounded-lg hover:bg-emerald-200 transition-colors"
                                                >
                                                    <span>Buka Surah</span>
                                                    <IoArrowForward className="w-3.5 h-3.5" />
                                                </Link>
                                                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                                                    isExpanded 
                                                        ? 'bg-emerald-600 text-white shadow-sm' 
                                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100'
                                                }`}>
                                                    <span>{isExpanded ? `Sembunyikan (${group.ayahs.length} Ayat)` : `Tampilkan (${group.ayahs.length} Ayat)`}</span>
                                                    {isExpanded ? (
                                                        <IoChevronUp className="w-4 h-4" />
                                                    ) : (
                                                        <IoChevronDown className="w-4 h-4" />
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Ayahs in Surah */}
                                        {isExpanded && (
                                            <div className="divide-y divide-gray-100">
                                                {group.ayahs.map((bookmark) => {
                                                    const bookmarkKey = `${bookmark.surah_number}-${bookmark.ayah_number}`;
                                                    const isPlayingThis = currentPlayingAyah === bookmarkKey;
                                                    const isFav = bookmark.pivot?.is_favorite || false;
                                                    const isEditingThisNote = editingNotes[bookmarkKey];
                                                    const hasNotes = Boolean(bookmark.pivot?.notes && bookmark.pivot.notes.trim().length > 0);

                                                    return (
                                                        <div 
                                                            key={`bm-${bookmark.id || bookmarkKey}`}
                                                            className="p-5 sm:p-6 hover:bg-gray-50/80 transition-colors"
                                                        >
                                                            {/* Top Ayah Badge & Actions */}
                                                            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100/80 text-emerald-800 font-semibold text-xs border border-emerald-200">
                                                                        <IoBookmark className="w-3.5 h-3.5 text-emerald-600" />
                                                                        <span>Ayat {bookmark.ayah_number}</span>
                                                                    </span>
                                                                    {isFav && (
                                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-medium text-xs">
                                                                            <IoHeart className="w-3 h-3 text-rose-500" />
                                                                            <span>Favorit</span>
                                                                        </span>
                                                                    )}
                                                                </div>

                                                                {/* Ayah Action Buttons Bar */}
                                                                <div className="flex items-center gap-1 sm:gap-2">
                                                                    {/* Audio Play Button */}
                                                                    <button
                                                                        onClick={() => playAyahAudio(bookmark.surah_number, bookmark.ayah_number)}
                                                                        className={`p-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
                                                                            isPlayingThis 
                                                                                ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-300' 
                                                                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                                                        }`}
                                                                        title="Dengarkan Murottal"
                                                                    >
                                                                        {isPlayingThis ? (
                                                                            <IoPauseCircle className="w-5 h-5 text-white" />
                                                                        ) : (
                                                                            <IoPlayCircle className="w-5 h-5 text-emerald-600" />
                                                                        )}
                                                                        <span className="hidden md:inline">
                                                                            {isPlayingThis ? 'Jeda Audio' : 'Murottal'}
                                                                        </span>
                                                                    </button>

                                                                    {/* Open Verse in Surah */}
                                                                    <button
                                                                        onClick={() => navigate(`/surah/${bookmark.surah_number}/${bookmark.ayah_number}`)}
                                                                        className="p-2 rounded-xl text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors flex items-center gap-1.5"
                                                                        title="Buka ayat di halaman Surah"
                                                                    >
                                                                        <IoBookOutline className="w-4 h-4 text-gray-600" />
                                                                        <span className="hidden md:inline">Buka Ayat</span>
                                                                    </button>

                                                                    {/* Toggle Favorite */}
                                                                    <button
                                                                        onClick={() => handleToggleFavorite(bookmark)}
                                                                        className={`p-2 rounded-xl transition-colors ${
                                                                            isFav 
                                                                                ? 'text-rose-600 bg-rose-50 hover:bg-rose-100' 
                                                                                : 'text-gray-400 hover:text-rose-600 hover:bg-rose-50'
                                                                        }`}
                                                                        title={isFav ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                                                                    >
                                                                        {isFav ? (
                                                                            <IoHeart className="w-5 h-5" />
                                                                        ) : (
                                                                            <IoHeartOutline className="w-5 h-5" />
                                                                        )}
                                                                    </button>

                                                                    {/* Copy Verse */}
                                                                    <button
                                                                        onClick={() => handleCopyVerse(bookmark)}
                                                                        className="p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                                                                        title="Salin teks ayat"
                                                                    >
                                                                        <IoCopyOutline className="w-4 h-4" />
                                                                    </button>

                                                                    {/* Share Verse */}
                                                                    <button
                                                                        onClick={() => handleShareVerse(bookmark)}
                                                                        className="p-2 rounded-xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                                                                        title="Bagikan ayat"
                                                                    >
                                                                        <IoShareSocialOutline className="w-4 h-4" />
                                                                    </button>

                                                                    {/* Delete Bookmark */}
                                                                    <button
                                                                        onClick={() => handleDeleteBookmark(bookmark)}
                                                                        className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                                                        title="Hapus penanda"
                                                                    >
                                                                        <IoTrashOutline className="w-4 h-4" />
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {/* Arabic Text Display */}
                                                            {bookmark.text_arabic && (
                                                                <div className="mb-4 p-4 sm:p-5 bg-gradient-to-r from-gray-50/90 to-emerald-50/30 rounded-2xl border border-gray-100">
                                                                    <p 
                                                                        className="text-right text-2xl sm:text-3xl leading-loose font-arabic text-gray-900 select-text"
                                                                        dir="rtl"
                                                                    >
                                                                        {bookmark.text_arabic}
                                                                    </p>
                                                                </div>
                                                            )}

                                                            {/* Indonesian Translation */}
                                                            {bookmark.text_indonesian && (
                                                                <div className="mb-4">
                                                                    <p className="text-gray-700 text-sm sm:text-base leading-relaxed select-text">
                                                                        {bookmark.text_indonesian}
                                                                    </p>
                                                                </div>
                                                            )}

                                                            {/* Notes Tadabbur Section */}
                                                            <div className="mt-4 pt-3 border-t border-gray-100">
                                                                <div className="flex items-center justify-between mb-2">
                                                                    <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                                                                        <IoPencilOutline className="w-3.5 h-3.5 text-amber-600" />
                                                                        <span>Catatan Tadabbur:</span>
                                                                    </div>

                                                                    {!isEditingThisNote && (
                                                                        <button
                                                                            onClick={() => startEditingNotes(bookmarkKey, bookmark.pivot?.notes)}
                                                                            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                                                                        >
                                                                            <IoPencilOutline className="w-3.5 h-3.5" />
                                                                            <span>{hasNotes ? 'Edit Catatan' : '+ Tambah Catatan'}</span>
                                                                        </button>
                                                                    )}
                                                                </div>

                                                                {isEditingThisNote ? (
                                                                    <div className="space-y-2.5 bg-amber-50/40 p-3.5 rounded-2xl border border-amber-200/80">
                                                                        <textarea
                                                                            value={tempNotes[bookmarkKey] || ''}
                                                                            onChange={(e) => setTempNotes(prev => ({ ...prev, [bookmarkKey]: e.target.value }))}
                                                                            placeholder="Tuliskan catatan tadabbur, pelajaran berharga, atau doa terkait ayat ini..."
                                                                            className="w-full p-3 text-xs sm:text-sm border border-amber-200 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none resize-none bg-white"
                                                                            rows={3}
                                                                            maxLength={1000}
                                                                        />
                                                                        <div className="flex items-center justify-between text-xs text-gray-500">
                                                                            <span>{(tempNotes[bookmarkKey] || '').length} / 1000 karakter</span>
                                                                            <div className="flex items-center gap-2">
                                                                                <button
                                                                                    onClick={() => cancelEditingNotes(bookmarkKey)}
                                                                                    disabled={updatingNotes[bookmarkKey]}
                                                                                    className="px-3 py-1.5 rounded-lg text-gray-600 hover:bg-gray-200 text-xs font-medium transition-colors"
                                                                                >
                                                                                    Batal
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => saveNotes(bookmark)}
                                                                                    disabled={updatingNotes[bookmarkKey]}
                                                                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-sm disabled:opacity-50 inline-flex items-center gap-1"
                                                                                >
                                                                                    {updatingNotes[bookmarkKey] ? (
                                                                                        <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                                                                    ) : (
                                                                                        <IoCheckmarkOutline className="w-3.5 h-3.5" />
                                                                                    )}
                                                                                    <span>Simpan</span>
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                ) : hasNotes ? (
                                                                    <div className="p-3.5 bg-gradient-to-r from-amber-50/80 to-yellow-50/40 border-l-4 border-amber-400 rounded-xl text-xs sm:text-sm text-gray-800">
                                                                        <p className="whitespace-pre-wrap">{bookmark.pivot.notes}</p>
                                                                    </div>
                                                                ) : (
                                                                    <p className="text-xs text-gray-400 italic">
                                                                        Belum ada catatan untuk ayat ini. Klik "+ Tambah Catatan" untuk menulis tadabbur Anda.
                                                                    </p>
                                                                )}
                                                            </div>

                                                            {/* Bookmark Added Timestamp */}
                                                            {bookmark.pivot?.created_at && (
                                                                <div className="mt-3 text-[11px] text-gray-400 flex items-center gap-1">
                                                                    <IoTimeOutline className="w-3 h-3" />
                                                                    <span>
                                                                        Ditandai pada: {new Date(bookmark.pivot.created_at).toLocaleDateString('id-ID', {
                                                                            year: 'numeric',
                                                                            month: 'long',
                                                                            day: 'numeric'
                                                                        })}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                        </>
                    )}
                </div>
            </div>
        </>
    );
}

export default UserBookmarksPage;
