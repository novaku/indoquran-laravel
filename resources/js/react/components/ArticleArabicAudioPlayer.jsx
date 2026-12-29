import React from 'react';
import {
  PlayIcon as SolidPlayIcon,
  PauseIcon as SolidPauseIcon,
} from '@heroicons/react/24/solid';
import HaditsAudioPlayer from './HaditsAudioPlayer';

/**
 * Compact inline audio player control for Arabic text blocks inside articles.
 * Reuses the page-level useArabicSpeech instance (Web Speech API / Chrome TTS)
 * so only one Arabic block plays at a time.
 */
const ArticleArabicAudioPlayer = ({ blockId, arabicText, speech }) => {
  if (!speech || !speech.isSupported || !arabicText) {
    return null;
  }

  const isActive = speech.activeId === blockId;
  const isPlaying = isActive && speech.isPlaying;

  const handleToggle = () => {
    if (isActive) {
      if (speech.isPlaying) {
        speech.pause();
      } else {
        speech.resume();
      }
    } else {
      speech.play(blockId, arabicText);
    }
  };

  return (
    <div className="mt-2 mb-6">
      <button
        type="button"
        onClick={handleToggle}
        className={`group inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
          isActive
            ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
            : 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200/80 dark:border-emerald-800/70 shadow-2xs'
        }`}
        aria-label={isActive ? (isPlaying ? 'Jeda audio teks Arab' : 'Lanjutkan audio teks Arab') : 'Putar audio teks Arab'}
        title="Putar audio pembacaan teks Arab menggunakan suara bawaan browser"
      >
        <span
          className={`flex-shrink-0 flex items-center justify-center w-5 h-5 rounded-md transition-transform ${
            isActive
              ? 'bg-white/20 text-white'
              : 'bg-emerald-600 text-white group-hover:scale-105'
          }`}
        >
          {isPlaying ? (
            <SolidPauseIcon className="w-3 h-3 fill-current" />
          ) : (
            <SolidPlayIcon className="w-3 h-3 ml-0.5 fill-current" />
          )}
        </span>
        <span>
          {isActive ? (isPlaying ? 'Jeda Audio Arab' : 'Lanjut Audio Arab') : 'Putar Audio Arab'}
        </span>
      </button>

      {isActive && (
        <div className="mt-2.5">
          <HaditsAudioPlayer haditsId={blockId} speech={speech} />
        </div>
      )}
    </div>
  );
};

export default ArticleArabicAudioPlayer;
