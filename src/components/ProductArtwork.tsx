import React, { useEffect, useRef, useState } from 'react';
import lottie, { type AnimationItem } from 'lottie-web';
import {
  Crown,
  Gamepad2,
  Gem,
  Gift,
  KeyRound,
  Megaphone,
  Smartphone,
  Sparkles,
  Star,
} from 'lucide-react';
import type { PurchaseProductKey } from '../shared/types';

export function ProductIcon({
  product,
  className = 'w-5 h-5',
}: {
  product: PurchaseProductKey;
  className?: string;
}) {
  switch (product) {
    case 'stars':
      return <Star className={className} />;
    case 'post_stars':
      return <Megaphone className={className} />;
    case 'premium':
      return <Crown className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'donat':
      return <Gamepad2 className={className} />;
    case 'number':
      return <Smartphone className={className} />;
    case 'nft':
      return <Gem className={className} />;
    case 'rent':
      return <KeyRound className={className} />;
    case 'custom':
      return <Sparkles className={className} />;
  }
}

const lottieJsonMemoryCache = new Map<string, Promise<Record<string, unknown> | null>>();

function loadFragmentLottieJson(slug: string): Promise<Record<string, unknown> | null> {
  const cached = lottieJsonMemoryCache.get(slug);
  if (cached) return cached;

  const promise = fetch(`/api/nft-lottie/${encodeURIComponent(slug)}`)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as Record<string, unknown>;
      if (!json || !Array.isArray((json as { layers?: unknown[] }).layers)) return null;
      return json;
    })
    .catch(() => null);

  lottieJsonMemoryCache.set(slug, promise);
  return promise;
}

/**
 * Renders the authentic original Telegram NFT collectible visual & animation
 * (official Background, Pattern/Naqsh, and animated Gift Model) via Fragment Lottie
 * with zero extra overlays or decorative clutter.
 */
export function CollectibleVisual({
  src,
  fragmentSlug,
  title,
  category = 'gift',
}: {
  src?: string;
  fragmentSlug?: string | null;
  title: string;
  collection?: string;
  seed?: number;
  category?: 'gift' | 'username';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const [lottieReady, setLottieReady] = useState(false);
  const [lottieFailed, setLottieFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);
  // Only fetch/instantiate the Lottie once the card is near the viewport:
  // a catalog page has 24 cards and starting them all on mount is what made the list heavy.
  const [nearViewport, setNearViewport] = useState(false);

  const fallbackImgUrl =
    src || (fragmentSlug ? `https://nft.fragment.com/gift/${fragmentSlug}.webp` : '');

  useEffect(() => {
    setFallbackFailed(false);
  }, [src, fragmentSlug]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || nearViewport) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNearViewport(true);
          io.disconnect();
        }
      },
      { rootMargin: '240px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [nearViewport]);

  useEffect(() => {
    if (!nearViewport) return;
    if (category !== 'gift' || !fragmentSlug) {
      setLottieReady(false);
      setLottieFailed(false);
      return;
    }

    let cancelled = false;
    setLottieReady(false);
    setLottieFailed(false);

    if (animRef.current) {
      animRef.current.destroy();
      animRef.current = null;
    }

    const host = containerRef.current;
    if (!host) return;

    let observer: IntersectionObserver | null = null;

    void loadFragmentLottieJson(fragmentSlug).then((animationData) => {
      if (cancelled || !containerRef.current) return;
      if (!animationData) {
        setLottieFailed(true);
        return;
      }

      const anim = lottie.loadAnimation({
        container: containerRef.current,
        renderer: 'svg',
        loop: true,
        autoplay: false,
        animationData,
        rendererSettings: {
          preserveAspectRatio: 'xMidYMid slice',
          progressiveLoad: true,
        },
      });

      animRef.current = anim;
      setLottieReady(true);

      if (typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                anim.play();
              } else {
                anim.pause();
              }
            }
          },
          { rootMargin: '180px' }
        );
        observer.observe(containerRef.current);
      } else {
        anim.play();
      }
    });

    return () => {
      cancelled = true;
      if (observer) observer.disconnect();
      if (animRef.current) {
        animRef.current.destroy();
        animRef.current = null;
      }
    };
  }, [fragmentSlug, category, nearViewport]);

  if (category === 'username') {
    return (
      <div className="w-full h-full bg-slate-900 text-white flex items-center justify-center select-none">
        <span className="font-display text-2xl font-bold tracking-tight" aria-hidden="true">
          @
        </span>
      </div>
    );
  }

  return (
    <div
      className="w-full h-full relative overflow-hidden bg-slate-100 dark:bg-slate-800 select-none"
      aria-label={title}
    >
      {/* Pure fallback static image (shown if Lottie is loading or unavailable) */}
      {fallbackImgUrl && !lottieReady && !fallbackFailed && (
        <img
          src={fallbackImgUrl}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFallbackFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {(lottieFailed || !fragmentSlug) && (fallbackFailed || !fallbackImgUrl) && (
        <div className="absolute inset-0 flex items-center justify-center text-3xl opacity-60" aria-hidden="true">
          🎁
        </div>
      )}

      {/* Official Telegram NFT Lottie container (renders Background, Pattern, and animated Model) */}
      <div
        ref={containerRef}
        data-testid={fragmentSlug ? `nft-lottie-${fragmentSlug}` : 'nft-lottie'}
        className={`lottie-container absolute inset-0 w-full h-full transition-opacity duration-150 ${
          lottieReady && !lottieFailed ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />
    </div>
  );
}
