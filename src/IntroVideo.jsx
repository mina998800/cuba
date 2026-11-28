import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

// انترو الموقع: فيديو البراند بيشتغل أول ما الموقع يفتح، مع زر تخطي
export default function IntroVideo({ onDone }) {
  const vid = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    setTimeout(onDone, 400);
  };

  useEffect(() => {
    const v = vid.current;
    document.body.style.overflow = 'hidden';
    if (!v) return () => { document.body.style.overflow = ''; };
    v.muted = true;
    const tryPlay = () => {
      const p = v.play();
      if (p && p.catch) p.catch(() => setBlocked(true));
    };
    tryPlay();
    const onTime = () => { if (v.duration) setProgress(Math.min(1, v.currentTime / v.duration)); };
    v.addEventListener('timeupdate', onTime);
    return () => {
      v.removeEventListener('timeupdate', onTime);
      document.body.style.overflow = '';
    };
  }, []);

  const toggleSound = () => {
    const v = vid.current;
    if (!v) return;
    const next = !muted;
    v.muted = next;
    setMuted(next);
    if (!next && v.paused) v.play().catch(() => {});
  };

  return (
    <motion.div className="intro" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} transition={{ duration: 0.4 }}>
      <div className="intro-bg" style={{ backgroundImage: 'url(/assets/intro-poster.jpg)' }} />
      <video
        ref={vid}
        className="intro-video"
        src="/assets/intro.mp4"
        poster="/assets/intro-poster.jpg"
        playsInline
        muted={muted}
        autoPlay
        preload="auto"
        onEnded={finish}
        onError={finish}
      />

      {blocked && (
        <button className="intro-play" onClick={() => { setBlocked(false); const v = vid.current; if (v) { v.muted = true; setMuted(true); v.play().catch(() => setBlocked(true)); } }}>
          ▶ شغّل الفيديو
        </button>
      )}

      <button className="intro-skip" onClick={finish}>تخطي ⟶</button>

      <div className="intro-bottom">
        <div className="intro-bar"><span style={{ width: (progress * 100).toFixed(1) + '%' }} /></div>
        <button className="intro-sound" onClick={toggleSound}>{muted ? '🔊 شغّل الصوت' : '🔇 اكتم الصوت'}</button>
      </div>
    </motion.div>
  );
}
