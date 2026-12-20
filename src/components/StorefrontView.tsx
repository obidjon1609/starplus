import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Clock,
  Megaphone,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Wrench,
} from 'lucide-react';
import type { SeasonPreference, SeasonThemeConfig } from '../shared/seasons';
import type {
  ProductKey,
  PurchaseProductKey,
  TpGiftItem,
  TpNftCollection,
  TpNftItem,
  TpNumberCountry,
  TpOrder,
  TpRentItem,
} from '../shared/types';
import { DEFAULT_ENABLED_PRODUCTS, DEFAULT_PARTNER_CONFIG } from '../shared/pricing';
import {
  buildFragmentGiftSlug,
  formatUzs,
  generateRequestId,
  normalizePostLink,
  normalizeTelegramUsername,
  validateGiftComment,
  validatePlayerId,
} from '../shared/validation';
import {
  fetchDonatCatalog,
  fetchGiftCatalog,
  fetchNftCatalog,
  fetchNumberCatalog,
  fetchPremiumCatalog,
  fetchQuote,
  fetchRentCatalog,
  fetchSingleOrder,
  requestNumberCode,
  submitPurchase,
  type PurchaseResponse,
  type StorefrontBootstrap,
} from '../utils/api';
import { triggerHaptic } from '../utils/telegramWebApp';
import { BentoWidgets } from './BentoWidgets';
import { CollectibleVisual, ProductIcon } from './ProductArtwork';

interface StorefrontViewProps {
  bootstrap: StorefrontBootstrap;
  activeSeason: SeasonThemeConfig;
  seasonPref: SeasonPreference;
  onSelectSeason: (pref: SeasonPreference) => void;
  isDark: boolean;
  onToggleDark: () => void;
  ordersCount: number;
  onOrderCreated: (order: TpOrder) => void;
  onNavigateOrders: () => void;
}

type CategoryGroupKey = 'all' | 'stars' | 'premium' | 'gift' | 'numbers' | 'nft' | 'donat' | 'custom';

const CATEGORY_FILTERS: Array<{
  key: CategoryGroupKey;
  label: string;
  products: PurchaseProductKey[];
}> = [
  {
    key: 'all',
    label: 'Barchasi',
    products: ['stars', 'post_stars', 'premium', 'gift', 'number', 'nft', 'rent', 'donat', 'custom'],
  },
  { key: 'stars', label: 'Stars', products: ['stars', 'post_stars'] },
  { key: 'premium', label: 'Premium', products: ['premium'] },
  { key: 'gift', label: 'Gift', products: ['gift'] },
  { key: 'numbers', label: 'Numbers', products: ['number'] },
  { key: 'nft', label: 'NFT', products: ['nft', 'rent'] },
  { key: 'donat', label: 'Donat', products: ['donat'] },
  { key: 'custom', label: 'Maxsus', products: ['custom'] },
];

const PRODUCT_TABS: Array<{
  key: PurchaseProductKey;
  label: string;
  category: Exclude<CategoryGroupKey, 'all'>;
}> = [
  { key: 'stars', label: 'Stars', category: 'stars' },
  { key: 'post_stars', label: 'Post Stars', category: 'stars' },
  { key: 'premium', label: 'Premium', category: 'premium' },
  { key: 'gift', label: 'Giftlar', category: 'gift' },
  { key: 'number', label: 'TG Nomer', category: 'numbers' },
  { key: 'nft', label: 'NFT Gift', category: 'nft' },
  { key: 'rent', label: 'NFT Ijara', category: 'nft' },
  { key: 'donat', label: "O'yin Donat", category: 'donat' },
  { key: 'custom', label: 'Maxsus', category: 'custom' },
];

const FEATURED_COLLECTION_MATCHES = [
  { key: 'plushpepe', match: 'plush pepe', label: 'Plush Pepe' },
  { key: 'durovscap', match: 'durov’s cap', altMatch: "durov's cap", label: "Durov's Cap" },
  { key: 'heartlocket', match: 'heart locket', label: 'Heart Locket' },
  { key: 'astralshard', match: 'astral shard', label: 'Astral Shard' },
  { key: 'snoopdogg', match: 'snoop dogg', label: 'Snoop Dogg' },
];

const POST_STARS_PRESETS = [10, 25, 50, 100, 250, 500];

export function StorefrontView({
  bootstrap,
  activeSeason,
  seasonPref,
  onSelectSeason,
  isDark,
  onToggleDark,
  ordersCount,
  onOrderCreated,
  onNavigateOrders,
}: StorefrontViewProps) {
  const settings = bootstrap.settings || {
    heroTagline: DEFAULT_PARTNER_CONFIG.heroTagline,
    heroTitle: DEFAULT_PARTNER_CONFIG.heroTitle,
    maintenanceMode: false,
    maintenanceMessage: DEFAULT_PARTNER_CONFIG.maintenanceMessage,
    announcement: DEFAULT_PARTNER_CONFIG.announcement,
    enabledProducts: DEFAULT_ENABLED_PRODUCTS,
    starsPresets: DEFAULT_PARTNER_CONFIG.starsPresets,
    starsMin: DEFAULT_PARTNER_CONFIG.starsMin,
    starsMax: DEFAULT_PARTNER_CONFIG.starsMax,
    rentMaxDays: DEFAULT_PARTNER_CONFIG.rentMaxDays,
    defaultSeason: 'auto' as const,
    defaultTheme: 'light' as const,
    allowUserThemeSwitch: true,
    showBentoWidgets: true,
    showGuideTab: true,
    customOffers: [],
  };

  const starsPresets = settings.starsPresets?.length
    ? settings.starsPresets
    : DEFAULT_PARTNER_CONFIG.starsPresets;
  const starsMin = settings.starsMin || 50;
  const starsMax = settings.starsMax || 100000;
  const rentMaxDays = settings.rentMaxDays || 90;
  const customOffers = settings.customOffers || [];

  const [activeCategory, setActiveCategory] = useState<CategoryGroupKey>('all');
  const [activeProduct, setActiveProduct] = useState<PurchaseProductKey>('stars');
  const [selectedCustomOfferId, setSelectedCustomOfferId] = useState<string>('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [originalSellPrice, setOriginalSellPrice] = useState<number | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [showWidgetsMobile, setShowWidgetsMobile] = useState(false);
  const configuratorRef = useRef<HTMLDivElement>(null);
  const checkoutRef = useRef<HTMLElement>(null);

  // Shared recipient / inputs
  const [username, setUsername] = useState(
    bootstrap.telegramUser?.username ? `@${bootstrap.telegramUser.username}` : ''
  );
  const [postLink, setPostLink] = useState('');
  const [starsAmount, setStarsAmount] = useState(500);
  const [postStarsAmount, setPostStarsAmount] = useState(50);
  const [premiumMonths, setPremiumMonths] = useState(3);
  const [selectedGiftId, setSelectedGiftId] = useState<number | null>(null);
  const [giftComment, setGiftComment] = useState('');
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [selectedDonatPkgId, setSelectedDonatPkgId] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [selectedNftId, setSelectedNftId] = useState<string>('');
  const [nftCollectionFilter, setNftCollectionFilter] = useState('');
  const [nftSearch, setNftSearch] = useState('');
  const [nftSort, setNftSort] = useState('price_asc');
  const [nftPage, setNftPage] = useState(1);
  const [nftTotal, setNftTotal] = useState(0);
  const [nftPages, setNftPages] = useState(1);
  const [rentCategory, setRentCategory] = useState<'gift' | 'username'>('gift');
  const [rentCollectionFilter, setRentCollectionFilter] = useState('');
  const [rentSearch, setRentSearch] = useState('');
  const [rentSort, setRentSort] = useState('price_asc');
  const [rentPage, setRentPage] = useState(1);
  const [rentTotal, setRentTotal] = useState(0);
  const [rentPages, setRentPages] = useState(1);
  const [selectedRentId, setSelectedRentId] = useState<number | null>(null);
  const [rentDays, setRentDays] = useState(7);

  // Catalog state
  const [premiumPackages, setPremiumPackages] = useState<
    Array<{ months: number; title: string; sellPrice: number }>
  >([]);
  const [gifts, setGifts] = useState<Array<TpGiftItem & { sellPrice: number }>>([]);
  const [donatGames, setDonatGames] = useState<
    Array<{
      game_id: number;
      name: string;
      packages: Array<{ id: number; name: string; sellPrice: number }>;
    }>
  >([]);
  const [countries, setCountries] = useState<Array<TpNumberCountry & { sellPrice: number }>>([]);
  const [nftCollections, setNftCollections] = useState<
    Array<TpNftCollection & { minSellPrice: number }>
  >([]);
  const [nftItems, setNftItems] = useState<Array<TpNftItem & { sellPrice: number }>>([]);
  const [rentCollections, setRentCollections] = useState<
    Array<TpNftCollection & { minSellPrice: number }>
  >([]);
  const [rentItems, setRentItems] = useState<Array<TpRentItem & { sellPricePerDay: number }>>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Live quote & checkout state
  const [quotedPrice, setQuotedPrice] = useState<number | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [currentRequestId, setCurrentRequestId] = useState<string>(() => generateRequestId('st'));
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<PurchaseResponse | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<{
    order: TpOrder;
    sellPrice: number;
  } | null>(null);
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeMessage, setCodeMessage] = useState<string | null>(null);

  const enabledTabs = useMemo(() => {
    return PRODUCT_TABS.filter((tab) => {
      if (tab.key === 'custom') return customOffers.length > 0;
      return settings.enabledProducts[tab.key] !== false;
    });
  }, [customOffers.length, settings.enabledProducts]);

  const visibleCategoryFilters = useMemo(() => {
    return CATEGORY_FILTERS.filter((cat) => {
      if (cat.key === 'all') return true;
      return enabledTabs.some((t) => cat.products.includes(t.key));
    });
  }, [enabledTabs]);

  const visibleProductTabs = useMemo(() => {
    if (activeCategory === 'all') return enabledTabs;
    return enabledTabs.filter((tab) => tab.category === activeCategory);
  }, [activeCategory, enabledTabs]);

  useEffect(() => {
    if (enabledTabs.length > 0 && !enabledTabs.some((t) => t.key === activeProduct)) {
      setActiveProduct(enabledTabs[0].key);
    }
  }, [activeProduct, enabledTabs]);

  useEffect(() => {
    if (customOffers.length > 0 && !customOffers.some((o) => o.id === selectedCustomOfferId)) {
      setSelectedCustomOfferId(customOffers[0].id);
    }
  }, [customOffers, selectedCustomOfferId]);

  // Reset receipt & regenerate request_id when switching products
  const handleProductChange = (key: PurchaseProductKey) => {
    setActiveProduct(key);
    setPurchaseError(null);
    setActiveReceipt(null);
    setCodeMessage(null);
    setCurrentRequestId(generateRequestId(key.slice(0, 4)));
  };

  const handleCategoryFilterChange = (category: CategoryGroupKey) => {
    setActiveCategory(category);
    const filter = visibleCategoryFilters.find((c) => c.key === category);
    if (filter && !filter.products.includes(activeProduct)) {
      const firstAvail = enabledTabs.find((t) => filter.products.includes(t.key));
      if (firstAvail) handleProductChange(firstAvail.key);
    }
  };

  const handleQuickSelectProduct = (product: ProductKey) => {
    if (settings.enabledProducts[product] === false) return;
    const tab = enabledTabs.find((t) => t.key === product);
    if (tab && activeCategory !== 'all' && activeCategory !== tab.category) {
      setActiveCategory('all');
    }
    handleProductChange(product);
    if (configuratorRef.current) {
      configuratorRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const starRateUzs = useMemo(() => {
    const starsMeta = bootstrap.products.find((p) => p.product === 'stars');
    return starsMeta?.sell_price_per_star || null;
  }, [bootstrap.products]);

  const nftCatalogTotal = useMemo(() => {
    if (nftTotal > 0) return nftTotal;
    const nftMeta = bootstrap.products.find((p) => p.product === 'nft');
    return nftMeta?.count || 7356;
  }, [bootstrap.products, nftTotal]);

  // Load catalogs lazily per active category (short debounce avoids burst requests on rapid filter clicks)
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setCatalogLoading(true);
      try {
        if (activeProduct === 'premium' && premiumPackages.length === 0) {
          const res = await fetchPremiumCatalog();
          if (!cancelled && res.ok) {
            setPremiumPackages(res.packages);
            if (res.packages[0]) setPremiumMonths(res.packages[0].months);
          }
        } else if (activeProduct === 'gift' && gifts.length === 0) {
          const res = await fetchGiftCatalog();
          if (!cancelled && res.ok) {
            setGifts(res.gifts);
            if (res.gifts[0]) setSelectedGiftId(res.gifts[0].id);
          }
        } else if (activeProduct === 'donat' && donatGames.length === 0) {
          const res = await fetchDonatCatalog();
          if (!cancelled && res.ok) {
            setDonatGames(res.games);
            if (res.games[0]) {
              setSelectedGameId(res.games[0].game_id);
              if (res.games[0].packages[0]) setSelectedDonatPkgId(res.games[0].packages[0].id);
            }
          }
        } else if (activeProduct === 'number' && countries.length === 0) {
          const res = await fetchNumberCatalog();
          if (!cancelled && res.ok) {
            setCountries(res.countries);
            if (res.countries[0]) setSelectedCountry(res.countries[0].code);
          }
        } else if (activeProduct === 'nft') {
          const res = await fetchNftCatalog({
            collection: nftCollectionFilter || undefined,
            search: nftSearch || undefined,
            sort: nftSort,
            page: nftPage,
            limit: 24,
          });
          if (!cancelled && res.ok) {
            if (res.collections.length > 0) {
              setNftCollections(res.collections);
            }
            setNftItems(res.items);
            setNftTotal(res.total || res.items.length);
            setNftPages(res.pages || 1);
            if (res.items[0] && !res.items.some((x) => x.id === selectedNftId)) {
              setSelectedNftId(res.items[0].id);
            }
          }
        } else if (activeProduct === 'rent') {
          const res = await fetchRentCatalog({
            category: rentCategory,
            collection: rentCategory === 'gift' ? rentCollectionFilter || undefined : undefined,
            search: rentSearch || undefined,
            sort: rentSort,
            page: rentPage,
            limit: 24,
          });
          if (!cancelled && res.ok) {
            if (Array.isArray(res.collections) && res.collections.length > 0) {
              setRentCollections(res.collections);
            } else if (rentCategory === 'username') {
              setRentCollections([]);
            }
            setRentItems(res.items);
            setRentTotal(res.total || res.items.length);
            setRentPages(res.pages || 1);
            if (res.items[0] && !res.items.some((x) => x.id === selectedRentId)) {
              setSelectedRentId(res.items[0].id);
            }
          }
        }
      } finally {
        if (!cancelled) setCatalogLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    activeProduct,
    nftCollectionFilter,
    nftSearch,
    nftSort,
    nftPage,
    rentCategory,
    rentCollectionFilter,
    rentSearch,
    rentSort,
    rentPage,
  ]);

  // Compute live price quote whenever selection changes
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      let payload: Record<string, unknown> | null = null;
      if (activeProduct === 'stars' && starsAmount >= starsMin && starsAmount <= starsMax) {
        payload = { product: 'stars', amount: starsAmount };
      } else if (activeProduct === 'post_stars' && postStarsAmount >= 1 && postStarsAmount <= 100000) {
        payload = { product: 'post_stars', amount: postStarsAmount };
      } else if (activeProduct === 'premium') {
        payload = { product: 'premium', months: premiumMonths };
      } else if (activeProduct === 'gift' && selectedGiftId) {
        payload = { product: 'gift', gift_id: selectedGiftId };
      } else if (activeProduct === 'donat' && selectedDonatPkgId) {
        payload = { product: 'donat', package_id: selectedDonatPkgId };
      } else if (activeProduct === 'number' && selectedCountry) {
        payload = { product: 'number', country: selectedCountry };
      } else if (activeProduct === 'nft' && selectedNftId) {
        payload = { product: 'nft', id: selectedNftId };
      } else if (activeProduct === 'rent' && selectedRentId && rentDays >= 1 && rentDays <= rentMaxDays) {
        payload = { product: 'rent', id: selectedRentId, days: rentDays };
      } else if (activeProduct === 'custom' && selectedCustomOfferId) {
        payload = { product: 'custom', offerId: selectedCustomOfferId };
      }

      if (!payload) {
        setQuotedPrice(null);
        setOriginalSellPrice(null);
        setPromoDiscount(0);
        setQuoteError(null);
        return;
      }

      if (appliedPromoCode) {
        payload.promoCode = appliedPromoCode;
      }

      setQuoteLoading(true);
      setQuoteError(null);
      setPromoError(null);
      const res = await fetchQuote(payload);
      if (!cancelled) {
        setQuoteLoading(false);
        if (res.ok && res.available !== false && typeof res.sellPrice === 'number') {
          setQuotedPrice(res.sellPrice);
          setOriginalSellPrice(
            typeof res.originalSellPrice === 'number' ? res.originalSellPrice : res.sellPrice
          );
          setPromoDiscount(res.promoDiscount || 0);
          setPromoError(res.promoError || null);
          setQuoteError(null);
        } else {
          setQuotedPrice(null);
          setOriginalSellPrice(null);
          setPromoDiscount(0);
          if (res.message) {
            setQuoteError(res.message);
          }
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    activeProduct,
    starsAmount,
    starsMin,
    starsMax,
    postStarsAmount,
    premiumMonths,
    selectedGiftId,
    selectedDonatPkgId,
    selectedCountry,
    selectedNftId,
    selectedRentId,
    rentDays,
    rentMaxDays,
    selectedCustomOfferId,
    appliedPromoCode,
  ]);

  // Poll processing / checking receipt automatically every 4s
  useEffect(() => {
    if (!activeReceipt) return;
    if (!['processing', 'checking'].includes(activeReceipt.order.status)) return;

    const timer = setInterval(async () => {
      const check = await fetchSingleOrder(activeReceipt.order.id);
      if (check.ok && check.order) {
        setActiveReceipt((prev) => (prev ? { ...prev, order: check.order! } : null));
        onOrderCreated(check.order);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [activeReceipt, onOrderCreated]);

  const selectedGift = gifts.find((g) => g.id === selectedGiftId) || null;
  const selectedGame = donatGames.find((g) => g.game_id === selectedGameId) || null;
  const selectedDonatPkg =
    selectedGame?.packages.find((p) => p.id === selectedDonatPkgId) || null;
  const selectedCountryObj = countries.find((c) => c.code === selectedCountry) || null;
  const selectedNft = nftItems.find((i) => i.id === selectedNftId) || null;
  const selectedRent = rentItems.find((i) => i.id === selectedRentId) || null;

  useEffect(() => {
    if (!selectedRent) return;
    if (rentDays < selectedRent.min_days) {
      setRentDays(selectedRent.min_days);
    } else if (rentDays > selectedRent.max_days) {
      setRentDays(selectedRent.max_days);
    }
  }, [selectedRent, rentDays]);

  const formatNftTitle = (item: TpNftItem | null) => {
    if (!item) return 'NFT Gift';
    return item.num && !item.name.includes(`#${item.num}`)
      ? `${item.name} #${item.num}`
      : item.name;
  };

  const featuredNftButtons = useMemo(() => {
    const resolved: Array<{ id: string; label: string }> = [{ id: '', label: 'Barchasi' }];
    for (const target of FEATURED_COLLECTION_MATCHES) {
      const found = nftCollections.find((c) => {
        const lower = c.name.toLowerCase();
        return lower.includes(target.match) || (target.altMatch ? lower.includes(target.altMatch) : false);
      });
      if (found) {
        resolved.push({ id: found.id, label: target.label });
      }
    }
    return resolved;
  }, [nftCollections]);

  const featuredRentButtons = useMemo(() => {
    const resolved: Array<{ id: string; label: string }> = [{ id: '', label: 'Barchasi' }];
    for (const target of FEATURED_COLLECTION_MATCHES) {
      const found = rentCollections.find((c) => {
        const lower = c.name.toLowerCase();
        return lower.includes(target.match) || (target.altMatch ? lower.includes(target.altMatch) : false);
      });
      if (found) {
        resolved.push({ id: found.id, label: target.label });
      }
    }
    return resolved;
  }, [rentCollections]);

  const selectedCustomOffer = customOffers.find((o) => o.id === selectedCustomOfferId) || null;

  const effectivePrice =
    quotedPrice !== null
      ? quotedPrice
      : activeProduct === 'nft' && selectedNft
        ? selectedNft.sellPrice
        : activeProduct === 'rent' && selectedRent && !quoteError
          ? selectedRent.sellPricePerDay * rentDays
          : activeProduct === 'custom' && selectedCustomOffer
            ? selectedCustomOffer.priceUzs
            : null;

  const validationError = useMemo(() => {
    if (settings.maintenanceMode) return settings.maintenanceMessage;
    if (activeProduct === 'stars') {
      if (!normalizeTelegramUsername(username)) return 'Qabul qiluvchi Telegram username kiriting (@durov).';
      if (!Number.isInteger(starsAmount) || starsAmount < starsMin || starsAmount > starsMax) {
        return `Stars miqdori ${starsMin} dan ${starsMax} gacha bo‘lishi kerak.`;
      }
    } else if (activeProduct === 'post_stars') {
      if (!normalizePostLink(postLink)) return 'To‘g‘ri post havolasini kiriting (https://t.me/kanal/123).';
      if (!Number.isInteger(postStarsAmount) || postStarsAmount < 1 || postStarsAmount > 100000) {
        return 'Stars miqdori 1 dan 100 000 gacha bo‘lishi kerak.';
      }
    } else if (activeProduct === 'premium') {
      if (!normalizeTelegramUsername(username)) return 'Qabul qiluvchi Telegram username kiriting.';
    } else if (activeProduct === 'gift') {
      if (!selectedGiftId) return 'Gift tanlang.';
      if (!normalizeTelegramUsername(username)) return 'Qabul qiluvchi Telegram username kiriting.';
      if (!validateGiftComment(giftComment).valid) return 'Izoh 200 belgidan oshmasligi kerak.';
    } else if (activeProduct === 'donat') {
      if (!selectedDonatPkgId) return 'Paket tanlang.';
      if (!validatePlayerId(playerId)) return 'O‘yinchi ID 4–20 ta raqamdan iborat bo‘lishi kerak.';
    } else if (activeProduct === 'number') {
      if (!selectedCountry) return 'Davlatni tanlang.';
    } else if (activeProduct === 'nft') {
      if (!selectedNftId) return 'NFT gift tanlang.';
      if (!normalizeTelegramUsername(username)) return 'Qabul qiluvchi Telegram username kiriting.';
    } else if (activeProduct === 'rent') {
      if (!selectedRentId) return 'Ijara mahsulotini tanlang.';
      if (rentDays < 1 || rentDays > rentMaxDays) return `Kunlar soni 1–${rentMaxDays} oralig‘ida bo‘lishi kerak.`;
    } else if (activeProduct === 'custom') {
      if (!selectedCustomOffer) return 'Maxsus taklifni tanlang.';
      if (selectedCustomOffer.requiresRecipient && !normalizeTelegramUsername(username)) {
        return 'Qabul qiluvchi Telegram username kiriting.';
      }
    }
    return null;
  }, [
    settings.maintenanceMode,
    settings.maintenanceMessage,
    activeProduct,
    username,
    starsAmount,
    starsMin,
    starsMax,
    postLink,
    postStarsAmount,
    selectedGiftId,
    giftComment,
    selectedDonatPkgId,
    playerId,
    selectedCountry,
    selectedNftId,
    selectedRentId,
    rentDays,
    rentMaxDays,
    selectedCustomOffer,
  ]);

  const executeBuy = async (reuseSameRequestId = false) => {
    if (validationError) return;
    const reqId = reuseSameRequestId ? currentRequestId : generateRequestId(activeProduct.slice(0, 4));
    if (!reuseSameRequestId) setCurrentRequestId(reqId);

    setPurchasing(true);
    setPurchaseError(null);
    setCodeMessage(null);

    const payload: { product: PurchaseProductKey; [key: string]: unknown } = {
      product: activeProduct,
      requestId: reqId,
    };
    if (appliedPromoCode) {
      payload.promoCode = appliedPromoCode;
    }

    if (activeProduct === 'stars') {
      payload.username = username;
      payload.amount = starsAmount;
    } else if (activeProduct === 'post_stars') {
      payload.post = postLink;
      payload.amount = postStarsAmount;
    } else if (activeProduct === 'premium') {
      payload.username = username;
      payload.months = premiumMonths;
    } else if (activeProduct === 'gift') {
      payload.gift_id = selectedGiftId;
      payload.username = username;
      if (giftComment.trim()) payload.comment = giftComment.trim();
    } else if (activeProduct === 'donat') {
      payload.package_id = selectedDonatPkgId;
      payload.player_id = playerId;
    } else if (activeProduct === 'number') {
      payload.country = selectedCountry;
    } else if (activeProduct === 'nft') {
      payload.id = selectedNftId;
      payload.recipient = username;
    } else if (activeProduct === 'rent') {
      payload.id = selectedRentId;
      payload.days = rentDays;
    } else if (activeProduct === 'custom') {
      payload.offerId = selectedCustomOfferId;
      if (selectedCustomOffer?.requiresRecipient) {
        payload.username = username;
      }
    }

    const res = await submitPurchase(payload);
    setPurchasing(false);

    if (!res.ok || !res.order) {
      triggerHaptic('error');
      setPurchaseError(res);
      return;
    }

    triggerHaptic('success');
    setActiveReceipt({ order: res.order, sellPrice: res.sellPrice || res.order.price });
    onOrderCreated(res.order);
    setCurrentRequestId(generateRequestId(activeProduct.slice(0, 4)));
  };

  const handleGetNumberCode = async (orderId: number) => {
    setCodeLoading(true);
    setCodeMessage(null);
    const res = await requestNumberCode(orderId);
    setCodeLoading(false);
    if (!res.ok) {
      setCodeMessage(res.message || 'Kod hali kelmagan, 5 soniyadan keyin urinib ko‘ring.');
      return;
    }
    if (res.order) {
      setActiveReceipt((prev) => (prev ? { ...prev, order: res.order! } : null));
    }
    setCodeMessage(
      `Kirish kodi: ${res.code}${res.password ? ` · 2FA Parol: ${res.password}` : ''}`
    );
  };

  const summaryTitle = useMemo(() => {
    switch (activeProduct) {
      case 'stars':
        return `${starsAmount.toLocaleString('uz-UZ')} Stars (Profil)`;
      case 'post_stars':
        return `${postStarsAmount.toLocaleString('uz-UZ')} Stars (Post)`;
      case 'premium':
        return `Telegram Premium — ${premiumMonths} oy`;
      case 'gift':
        return selectedGift ? `${selectedGift.emoji} ${selectedGift.name}` : 'Telegram Gift';
      case 'donat':
        return selectedDonatPkg
          ? `${selectedGame?.name} — ${selectedDonatPkg.name}`
          : "O'yin Donati";
      case 'number':
        return selectedCountryObj ? `TG Akkaunt — ${selectedCountryObj.name}` : 'TG Nomer';
      case 'nft':
        return formatNftTitle(selectedNft);
      case 'rent':
        return selectedRent ? `${selectedRent.name} (${rentDays} kun)` : 'NFT Ijara';
      case 'custom':
        return selectedCustomOffer
          ? `${selectedCustomOffer.emoji} ${selectedCustomOffer.title}`
          : 'Maxsus taklif';
    }
  }, [
    activeProduct,
    starsAmount,
    postStarsAmount,
    premiumMonths,
    selectedGift,
    selectedDonatPkg,
    selectedGame,
    selectedCountryObj,
    selectedNft,
    selectedRent,
    rentDays,
    selectedCustomOffer,
  ]);

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 md:py-9 pb-24 md:pb-12 space-y-5 sm:space-y-7">
      {/* Admin-configured Announcement Banner */}
      {settings.announcement?.enabled && settings.announcement.text && (
        <div
          data-testid="store-announcement"
          className={`px-4 py-3 rounded-[16px] border flex items-center gap-3 text-xs sm:text-sm font-medium ${
            settings.announcement.tone === 'warning'
              ? 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              : settings.announcement.tone === 'info'
                ? 'bg-[var(--cream-surface)] border-[var(--cream-border)] text-stone-800 dark:text-stone-200'
                : 'ios-accent-tint border-[var(--season-accent)]/30'
          }`}
        >
          <Megaphone className="w-4 h-4 shrink-0" />
          <span className="min-w-0 break-words">{settings.announcement.text}</span>
        </div>
      )}

      {/* Admin-configured Maintenance Banner */}
      {settings.maintenanceMode && (
        <div
          data-testid="store-maintenance-banner"
          className="p-4 sm:p-5 rounded-[18px] bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-3"
        >
          <Wrench className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs sm:text-sm text-amber-900 dark:text-amber-100">
            <p className="font-semibold">Texnik tanaffus rejimi faol</p>
            <p>{settings.maintenanceMessage}</p>
          </div>
        </div>
      )}

      {/* Focused Editorial Hero Strip */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-3 md:gap-6 border-b border-[var(--cream-border)] pb-4 md:pb-5">
        <div className="space-y-1.5 max-w-2xl min-w-0">
          <p className="text-xs font-semibold ios-accent-text">
            {bootstrap.telegramUser
              ? `Xush kelibsiz, ${bootstrap.telegramUser.first_name}`
              : settings.heroTagline}
            {' · '}
            {bootstrap.apiMode === 'live' ? 'Jonli API ulangan' : 'Sandbox sinov rejimi'}
          </p>
          <h1 className="font-display text-lg sm:text-3xl md:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-100 text-balance">
            {settings.heroTitle}
          </h1>
          <p className="hidden sm:block text-sm text-stone-600 dark:text-stone-400">
            Avtomatik yetkazib berish, narx himoyasi va har bir buyurtma uchun takrorlanmas tranzaksiya nazorati.
          </p>
        </div>

        <div className="hidden sm:grid grid-cols-3 gap-6 shrink-0 text-left sm:text-right">
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Yetkazish</p>
            <p className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
              5–60 soniya
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Xizmatlar</p>
            <p className="font-display text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
              {enabledTabs.length} ta bo‘lim
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500 dark:text-stone-400">Fasl</p>
            <p className="font-display text-base sm:text-lg font-semibold ios-accent-text">
              {activeSeason.label}
            </p>
          </div>
        </div>
      </section>

      {/* Responsive iOS Bento Widgets (controllable from Admin Panel) */}
      {settings.showBentoWidgets !== false && (
        <button
          type="button"
          onClick={() => setShowWidgetsMobile((v) => !v)}
          aria-expanded={showWidgetsMobile}
          className="sm:hidden ios-tap w-full flex items-center justify-between px-4 min-h-[44px] rounded-[14px] ios-track text-sm font-semibold text-stone-700 dark:text-stone-200"
        >
          <span>Fasl, mavzu va statistika</span>
          <span aria-hidden="true">{showWidgetsMobile ? '▲' : '▼'}</span>
        </button>
      )}
      {settings.showBentoWidgets !== false && (
        <div className={showWidgetsMobile ? '' : 'hidden sm:block'}>
        <BentoWidgets
          activeSeason={activeSeason}
          seasonPref={seasonPref}
          onSelectSeason={onSelectSeason}
          isDark={isDark}
          onToggleDark={onToggleDark}
          allowThemeSwitch={settings.allowUserThemeSwitch !== false}
          enabledProducts={settings.enabledProducts}
          starRateUzs={starRateUzs}
          ordersCount={ordersCount}
          nftTotalCount={nftCatalogTotal}
          onQuickSelectProduct={handleQuickSelectProduct}
          onNavigateOrders={onNavigateOrders}
        />
        </div>
      )}

      {/* Category Filter + Sub-product Switcher */}
      <section
        aria-label="Katalog filtri"
        ref={configuratorRef}
        className="space-y-3 scroll-mt-20 max-sm:sticky max-sm:top-12 max-sm:z-20 max-sm:-mx-3 max-sm:px-3 max-sm:py-2 max-sm:bg-[var(--cream-glass)] max-sm:backdrop-blur-xl"
      >
        <div
          role="group"
          aria-label="Xizmat toifalari filtri"
          className="hidden sm:flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-1 p-1 rounded-[16px] ios-track overflow-x-auto scrollbar-none max-w-full">
            {visibleCategoryFilters.map((cat) => {
              const selected = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  data-testid={`category-filter-${cat.key}`}
                  aria-pressed={selected}
                  onClick={() => handleCategoryFilterChange(cat.key)}
                  className={`ios-tap min-h-[38px] px-3 py-1.5 rounded-[12px] text-xs font-semibold whitespace-nowrap shrink-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)] ${
                    selected
                      ? 'ios-accent-bg shadow-xs'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap shrink-0 px-1">
            {visibleProductTabs.length} ta xizmat ko‘rsatilmoqda
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Mahsulot bo‘limlari"
          className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        >
          {visibleProductTabs.map((tab) => {
            const isActive = activeProduct === tab.key;
            return (
              <button
                key={tab.key}
                role="tab"
                type="button"
                data-testid={`product-tab-${tab.key}`}
                aria-selected={isActive}
                onClick={() => handleProductChange(tab.key)}
                className={`ios-tap min-h-[44px] px-4 py-2 rounded-[14px] text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)] ${
                  isActive
                    ? 'ios-accent-bg border-transparent shadow-sm'
                    : 'bg-[var(--cream-surface)] text-stone-700 dark:text-stone-200 border-[var(--cream-border)] hover:border-stone-400/40'
                }`}
              >
                <ProductIcon product={tab.key} className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Storefront Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-7 items-start">
        {/* Left: Product Configurator / Catalog */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* STARS */}
          {activeProduct === 'stars' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Profilga Telegram Stars yuborish
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  Minimal {starsMin} ta, maksimal {starsMax.toLocaleString('uz-UZ')} ta Stars. Qabul qiluvchi username ni kiriting.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="stars-username"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Qabul qiluvchi Telegram username
                </label>
                <input
                  id="stars-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="@durov yoki https://t.me/durov"
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>

              <div className="space-y-3">
                <label
                  htmlFor="stars-amount"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Stars miqdori
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {starsPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStarsAmount(preset)}
                      className={`ios-tap min-h-[44px] rounded-[14px] text-sm font-semibold tabular-nums border transition-all ${
                        starsAmount === preset
                          ? 'ios-accent-bg border-transparent'
                          : 'ios-track text-stone-800 dark:text-stone-200 hover:border-stone-400/50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="stars-amount"
                  type="number"
                  min={starsMin}
                  max={starsMax}
                  value={starsAmount}
                  onChange={(e) => setStarsAmount(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>
            </div>
          )}

          {/* POST STARS */}
          {activeProduct === 'post_stars' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Kanal yoki guruh postiga Stars reaksiyasi
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  Ommaviy yoki shaxsiy kanal post havolasini kiriting (1 – 100 000 Stars).
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="post-link"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Post havolasi
                </label>
                <input
                  id="post-link"
                  type="url"
                  value={postLink}
                  onChange={(e) => setPostLink(e.target.value)}
                  placeholder="https://t.me/durov/123"
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>

              <div className="space-y-3">
                <label
                  htmlFor="post-stars-amount"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Stars miqdori
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {POST_STARS_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPostStarsAmount(preset)}
                      className={`ios-tap min-h-[44px] rounded-[14px] text-sm font-semibold tabular-nums border transition-all ${
                        postStarsAmount === preset
                          ? 'ios-accent-bg border-transparent'
                          : 'ios-track text-stone-800 dark:text-stone-200 hover:border-stone-400/50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="post-stars-amount"
                  type="number"
                  min={1}
                  max={100000}
                  value={postStarsAmount}
                  onChange={(e) => setPostStarsAmount(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>
            </div>
          )}

          {/* PREMIUM */}
          {activeProduct === 'premium' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Telegram Premium sovg‘a obunasi
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  3, 6 yoki 12 oylik rasmiy sovg‘a obunasi. Yetkazilish muddati 1–3 daqiqa.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="premium-username"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Qabul qiluvchi Telegram username
                </label>
                <input
                  id="premium-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="@durov"
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {premiumPackages.map((pkg) => {
                  const selected = premiumMonths === pkg.months;
                  return (
                    <button
                      key={pkg.months}
                      type="button"
                      onClick={() => setPremiumMonths(pkg.months)}
                      className={`ios-tap p-4 rounded-[16px] border text-left transition-all ${
                        selected
                          ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                          : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                      }`}
                    >
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {pkg.months} oylik obuna
                      </p>
                      <p className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 mt-1">
                        {pkg.title}
                      </p>
                      <p className="font-mono text-sm font-semibold ios-accent-text mt-2 tabular-nums">
                        {formatUzs(pkg.sellPrice)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* GIFTS */}
          {activeProduct === 'gift' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Telegram Giftlar
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  Sovg‘ani tanlang, username va ixtiyoriy tabrik izohini kiriting.
                </p>
              </div>

              {catalogLoading && gifts.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      className="h-28 rounded-[16px] ios-track animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  {gifts.map((gift) => {
                    const selected = selectedGiftId === gift.id;
                    return (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => setSelectedGiftId(gift.id)}
                        className={`ios-tap p-3.5 rounded-[16px] border text-left transition-all min-w-0 ${
                          selected
                            ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                            : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                        }`}
                      >
                        <div className="text-2xl mb-1.5" aria-hidden="true">
                          {gift.emoji}
                        </div>
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {gift.name}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                          {gift.category}
                        </p>
                        <p className="font-mono text-xs font-semibold ios-accent-text mt-2 tabular-nums">
                          {formatUzs(gift.sellPrice)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--cream-border)]">
                <div className="space-y-1.5">
                  <label
                    htmlFor="gift-username"
                    className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                  >
                    Qabul qiluvchi username
                  </label>
                  <input
                    id="gift-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="@durov"
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="gift-comment"
                    className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                  >
                    Tabrik izohi (ixtiyoriy, max 200)
                  </label>
                  <input
                    id="gift-comment"
                    type="text"
                    maxLength={200}
                    value={giftComment}
                    onChange={(e) => setGiftComment(e.target.value)}
                    placeholder="Tabriklayman!"
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* DONAT */}
          {activeProduct === 'donat' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  O‘yin hisobini to‘ldirish (Donat)
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  O‘yin va paketni tanlang, so‘ng raqamli o‘yinchi ID sini kiriting.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {donatGames.map((g) => (
                  <button
                    key={g.game_id}
                    type="button"
                    onClick={() => {
                      setSelectedGameId(g.game_id);
                      if (g.packages[0]) setSelectedDonatPkgId(g.packages[0].id);
                    }}
                    className={`ios-tap min-h-[42px] px-4 py-2 rounded-[14px] text-sm font-semibold border transition-all ${
                      selectedGameId === g.game_id
                        ? 'ios-accent-bg border-transparent'
                        : 'ios-track text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>

              {selectedGame && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  {selectedGame.packages.map((pkg) => {
                    const selected = selectedDonatPkgId === pkg.id;
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => setSelectedDonatPkgId(pkg.id)}
                        className={`ios-tap p-3.5 rounded-[16px] border text-left transition-all min-w-0 ${
                          selected
                            ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                            : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                        }`}
                      >
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {pkg.name}
                        </p>
                        <p className="font-mono text-xs font-semibold ios-accent-text mt-1.5 tabular-nums">
                          {formatUzs(pkg.sellPrice)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5 pt-3 border-t border-[var(--cream-border)]">
                <label
                  htmlFor="player-id"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  O‘yinchi ID si (4–20 ta raqam)
                </label>
                <input
                  id="player-id"
                  type="text"
                  inputMode="numeric"
                  value={playerId}
                  onChange={(e) => setPlayerId(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Masalan: 5123456789"
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>
            </div>
          )}

          {/* NUMBER */}
          {activeProduct === 'number' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Tayyor Telegram Akkaunt (Nomer)
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  Raqam berilgach, Nicegram, iMe yoki Plus Messenger ilovasida kirish so‘rovini yuboring va kodni oling.
                </p>
              </div>

              <div className="p-3.5 rounded-[14px] bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                Muhim: Rasmiy Telegram ilovasidan so‘ralganda kod kelmaydi. Raqam berilgach pul qaytarilmaydi.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {countries.map((c) => {
                  const selected = selectedCountry === c.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      disabled={c.available <= 0}
                      onClick={() => setSelectedCountry(c.code)}
                      className={`ios-tap p-4 rounded-[16px] border text-left flex items-center justify-between gap-2 transition-all min-h-[60px] ${
                        selected
                          ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                          : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                      } ${c.available <= 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-stone-900 dark:text-stone-100 truncate">
                          {c.name} ({c.code})
                        </p>
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                          Qoldiq: {c.available} ta
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold ios-accent-text tabular-nums shrink-0">
                        {formatUzs(c.sellPrice)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* NFT GIFT */}
          {activeProduct === 'nft' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                    Noyob NFT Giftlar katalogi
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                    {nftCollections.length > 0
                      ? `${nftCollections.length} ta Telegram kolleksiyasi · ${nftTotal} ta mavjud NFT`
                      : 'Har bir NFT yagona — sotib olingach darhol katalogdan chiqadi.'}
                  </p>
                </div>
                <select
                  aria-label="Saralash"
                  value={nftSort}
                  onChange={(e) => {
                    setNftSort(e.target.value);
                    setNftPage(1);
                  }}
                  className="min-h-[40px] px-3 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-800 dark:text-stone-200 text-[16px] sm:text-xs font-medium"
                >
                  <option value="price_asc">Arzonidan</option>
                  <option value="price_desc">Qimmatidan</option>
                  <option value="number_asc">Raqam bo‘yicha</option>
                  <option value="name_asc">Nom bo‘yicha</option>
                </select>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="NFT qidirish"
                    value={nftSearch}
                    onChange={(e) => {
                      setNftSearch(e.target.value);
                      setNftPage(1);
                    }}
                    placeholder="Kolleksiya nomi yoki raqam..."
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                  />
                </div>
                <select
                  aria-label="Kolleksiya"
                  value={nftCollectionFilter}
                  onChange={(e) => {
                    setNftCollectionFilter(e.target.value);
                    setNftPage(1);
                  }}
                  className="min-h-[44px] px-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm sm:max-w-[230px]"
                >
                  <option value="">Barcha kolleksiyalar ({nftCollections.length})</option>
                  {nftCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.count})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {featuredNftButtons.map((col) => {
                  const activeCol = nftCollectionFilter === col.id;
                  return (
                    <button
                      key={col.id || 'all'}
                      type="button"
                      onClick={() => {
                        setNftCollectionFilter(col.id);
                        setNftPage(1);
                      }}
                      className={`ios-tap min-h-[36px] px-3 py-1.5 rounded-[12px] text-xs font-semibold whitespace-nowrap shrink-0 border transition-all ${
                        activeCol
                          ? 'ios-accent-bg border-transparent'
                          : 'ios-track text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {col.label}
                    </button>
                  );
                })}
              </div>

              {catalogLoading && nftItems.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="h-52 rounded-[18px] ios-track animate-pulse" />
                  ))}
                </div>
              ) : nftItems.length === 0 ? (
                <div className="p-8 rounded-[18px] border border-dashed border-[var(--cream-border)] text-center space-y-2">
                  <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                    Qidiruv bo‘yicha NFT topilmadi
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNftSearch('');
                      setNftCollectionFilter('');
                      setNftPage(1);
                    }}
                    className="px-3 py-1.5 rounded-[10px] text-xs font-semibold ios-accent-text hover:underline"
                  >
                    Filtrni tozalash
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {nftItems.map((item) => {
                    const selected = selectedNftId === item.id;
                    const displayName = formatNftTitle(item);
                    const slug = buildFragmentGiftSlug(item.collection_id || item.collection, item.num);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedNftId(item.id)}
                        className={`ios-tap rounded-[18px] border overflow-hidden text-left transition-all flex flex-col bg-[var(--cream-surface)] min-w-0 ${
                          selected
                            ? 'border-[var(--season-accent)] ring-2 ring-[var(--season-accent)]'
                            : 'border-[var(--cream-border)] hover:border-stone-400/50'
                        }`}
                      >
                        <div className="w-full aspect-square">
                          <CollectibleVisual
                            src={item.image}
                            fragmentSlug={slug}
                            title={displayName}
                          />
                        </div>
                        <div className="p-2.5 sm:p-3 space-y-1">
                          <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {displayName}
                          </p>
                          <p className="font-mono text-xs font-semibold ios-accent-text tabular-nums">
                            {formatUzs(item.sellPrice)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {nftPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-[var(--cream-border)]">
                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    Sahifa {nftPage} / {nftPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={nftPage <= 1}
                      onClick={() => setNftPage((p) => Math.max(1, p - 1))}
                      className="ios-tap min-h-[38px] px-3.5 py-1.5 rounded-[12px] ios-track text-xs font-semibold disabled:opacity-40"
                    >
                      Oldingi
                    </button>
                    <button
                      type="button"
                      disabled={nftPage >= nftPages}
                      onClick={() => setNftPage((p) => Math.min(nftPages, p + 1))}
                      className="ios-tap min-h-[38px] px-3.5 py-1.5 rounded-[12px] ios-track text-xs font-semibold disabled:opacity-40"
                    >
                      Keyingi
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-3 border-t border-[var(--cream-border)]">
                <label
                  htmlFor="nft-recipient"
                  className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                >
                  Qabul qiluvchi Telegram username
                </label>
                <input
                  id="nft-recipient"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="@durov"
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>
            </div>
          )}

          {/* NFT RENT */}
          {activeProduct === 'rent' && (
            <div className="ios-widget p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                    NFT Gift va Username Ijarasi
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                    {rentCategory === 'gift' && rentCollections.length > 0
                      ? `${rentCollections.length} ta Telegram kolleksiyasi · ${rentTotal.toLocaleString('uz-UZ')} ta ijara NFT`
                      : 'Ijaradan so‘ng Buyurtmalar bo‘limida Fragment (tc://) havolasini ulang.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rentCategory === 'gift' && (
                    <select
                      aria-label="Ijara saralash"
                      value={rentSort}
                      onChange={(e) => {
                        setRentSort(e.target.value);
                        setRentPage(1);
                      }}
                      className="min-h-[40px] px-2.5 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-800 dark:text-stone-200 text-[16px] sm:text-xs font-medium"
                    >
                      <option value="price_asc">Arzonidan</option>
                      <option value="price_desc">Qimmatidan</option>
                      <option value="number_asc">Raqam bo‘yicha</option>
                      <option value="name_asc">Nom bo‘yicha</option>
                    </select>
                  )}
                  <div className="flex items-center gap-1 p-1 ios-track rounded-[14px] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRentCategory('gift');
                        setRentPage(1);
                      }}
                      className={`ios-tap min-h-[34px] px-3 py-1 rounded-[10px] text-xs font-semibold transition-all ${
                        rentCategory === 'gift'
                          ? 'bg-white dark:bg-[#252834] text-stone-900 dark:text-white shadow-xs'
                          : 'text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      NFT Giftlar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRentCategory('username');
                        setRentCollectionFilter('');
                        setRentPage(1);
                      }}
                      className={`ios-tap min-h-[34px] px-3 py-1 rounded-[10px] text-xs font-semibold transition-all ${
                        rentCategory === 'username'
                          ? 'bg-white dark:bg-[#252834] text-stone-900 dark:text-white shadow-xs'
                          : 'text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      Username
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Ijara qidirish"
                    value={rentSearch}
                    onChange={(e) => {
                      setRentSearch(e.target.value);
                      setRentPage(1);
                    }}
                    placeholder="Kolleksiya nomi yoki raqam..."
                    className="w-full min-h-[44px] pl-10 pr-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                  />
                </div>
                {rentCategory === 'gift' && rentCollections.length > 0 && (
                  <select
                    aria-label="Ijara kolleksiyasi"
                    value={rentCollectionFilter}
                    onChange={(e) => {
                      setRentCollectionFilter(e.target.value);
                      setRentPage(1);
                    }}
                    className="min-h-[44px] px-3 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm sm:max-w-[230px]"
                  >
                    <option value="">Barcha kolleksiyalar ({rentCollections.length})</option>
                    {rentCollections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.count})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {rentCategory === 'gift' && featuredRentButtons.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {featuredRentButtons.map((col) => {
                    const activeCol = rentCollectionFilter === col.id;
                    return (
                      <button
                        key={col.id || 'all'}
                        type="button"
                        onClick={() => {
                          setRentCollectionFilter(col.id);
                          setRentPage(1);
                        }}
                        className={`ios-tap min-h-[36px] px-3 py-1.5 rounded-[12px] text-xs font-semibold whitespace-nowrap shrink-0 border transition-all ${
                          activeCol
                            ? 'ios-accent-bg border-transparent'
                            : 'ios-track text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        {col.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {catalogLoading && rentItems.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="h-52 rounded-[18px] ios-track animate-pulse" />
                  ))}
                </div>
              ) : rentItems.length === 0 ? (
                <div className="p-8 rounded-[18px] border border-dashed border-[var(--cream-border)] text-center space-y-2">
                  <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                    Qidiruv bo‘yicha ijara NFT topilmadi
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRentSearch('');
                      setRentCollectionFilter('');
                      setRentPage(1);
                    }}
                    className="px-3 py-1.5 rounded-[10px] text-xs font-semibold ios-accent-text hover:underline"
                  >
                    Filtrni tozalash
                  </button>
                </div>
              ) : rentCategory === 'gift' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {rentItems.map((item) => {
                    const selected = selectedRentId === item.id;
                    const slug = buildFragmentGiftSlug(item.collection_id || item.collection, item.num);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedRentId(item.id)}
                        className={`ios-tap rounded-[18px] border overflow-hidden text-left transition-all flex flex-col bg-[var(--cream-surface)] min-w-0 ${
                          selected
                            ? 'border-[var(--season-accent)] ring-2 ring-[var(--season-accent)]'
                            : 'border-[var(--cream-border)] hover:border-stone-400/50'
                        }`}
                      >
                        <div className="w-full aspect-square">
                          <CollectibleVisual
                            src={item.image}
                            fragmentSlug={slug}
                            title={item.name}
                            category="gift"
                          />
                        </div>
                        <div className="p-2.5 sm:p-3 space-y-1">
                          <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {item.name}
                          </p>
                          <p className="font-mono text-xs font-semibold ios-accent-text tabular-nums">
                            {formatUzs(item.sellPricePerDay)} / kun
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  {rentItems.map((item) => {
                    const selected = selectedRentId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedRentId(item.id)}
                        className={`ios-tap p-3.5 rounded-[16px] border text-left flex gap-3.5 items-center transition-all min-w-0 ${
                          selected
                            ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                            : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                        }`}
                      >
                        <div className="w-16 h-16 rounded-[12px] overflow-hidden shrink-0">
                          <CollectibleVisual
                            title={item.name}
                            category="username"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {item.min_days}–{item.max_days} kun
                          </p>
                          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {item.name}
                          </p>
                          <p className="font-mono text-xs font-semibold ios-accent-text tabular-nums">
                            {formatUzs(item.sellPricePerDay)} / kun
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {rentPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-[var(--cream-border)]">
                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    Sahifa {rentPage} / {rentPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={rentPage <= 1}
                      onClick={() => setRentPage((p) => Math.max(1, p - 1))}
                      className="ios-tap min-h-[38px] px-3.5 py-1.5 rounded-[12px] ios-track text-xs font-semibold disabled:opacity-40"
                    >
                      Oldingi
                    </button>
                    <button
                      type="button"
                      disabled={rentPage >= rentPages}
                      onClick={() => setRentPage((p) => Math.min(rentPages, p + 1))}
                      className="ios-tap min-h-[38px] px-3.5 py-1.5 rounded-[12px] ios-track text-xs font-semibold disabled:opacity-40"
                    >
                      Keyingi
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 pt-3 border-t border-[var(--cream-border)]">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="rent-days"
                    className="text-sm font-medium text-stone-700 dark:text-stone-300"
                  >
                    Ijara muddati (kun)
                  </label>
                  <span className="font-mono text-sm font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
                    {rentDays} kun
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 3, 7, 14, 30].filter((d) => d <= rentMaxDays).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRentDays(d)}
                      className={`ios-tap min-h-[38px] px-3 py-1.5 rounded-[12px] text-xs font-semibold border tabular-nums ${
                        rentDays === d
                          ? 'ios-accent-bg border-transparent'
                          : 'ios-track text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {d} kun
                    </button>
                  ))}
                </div>
                <input
                  id="rent-days"
                  type="number"
                  min={selectedRent?.min_days || 1}
                  max={Math.min(selectedRent?.max_days || 90, rentMaxDays)}
                  value={rentDays}
                  onChange={(e) => setRentDays(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                />
              </div>
            </div>
          )}

          {/* CUSTOM OFFERS */}
          {activeProduct === 'custom' && customOffers.length > 0 && (
            <div className="ios-widget p-4 sm:p-6 space-y-5 sm:space-y-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Maxsus takliflar va VIP xizmatlar
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                  Do‘kon administratori tomonidan qo‘shilgan maxsus paketlarni tanlang.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customOffers.map((offer) => {
                  const selected = selectedCustomOfferId === offer.id;
                  return (
                    <button
                      key={offer.id}
                      type="button"
                      data-testid={`custom-offer-${offer.id}`}
                      onClick={() => setSelectedCustomOfferId(offer.id)}
                      className={`ios-tap p-4 rounded-[16px] border text-left transition-all min-w-0 ${
                        selected
                          ? 'border-[var(--season-accent)] bg-[var(--season-tint)] ring-1 ring-[var(--season-accent)]'
                          : 'border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#1E212A] hover:border-stone-400/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-2xl">{offer.emoji}</span>
                        <span className="font-mono text-xs font-semibold ios-accent-text tabular-nums">
                          {formatUzs(offer.priceUzs)}
                        </span>
                      </div>
                      <p className="font-display text-base font-semibold text-stone-900 dark:text-stone-100 mt-2 truncate">
                        {offer.title}
                      </p>
                      {offer.description && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2">
                          {offer.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedCustomOffer?.requiresRecipient && (
                <div className="space-y-1.5 pt-3 border-t border-[var(--cream-border)]">
                  <label
                    htmlFor="custom-recipient"
                    className="block text-sm font-medium text-stone-700 dark:text-stone-300"
                  >
                    Telegram username
                  </label>
                  <input
                    id="custom-recipient"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="@durov"
                    className="w-full min-h-[44px] px-3.5 rounded-[14px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 text-[16px] sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--season-accent)]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Mobile in-flow quick jump to checkout (keeps sticky header/footer <= 15%) */}
          <button
            type="button"
            onClick={() => checkoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="lg:hidden ios-tap w-full min-h-[44px] px-4 rounded-[16px] ios-track flex items-center justify-between text-xs font-semibold text-stone-800 dark:text-stone-100"
          >
            <span>
              Jami to‘lov:{' '}
              <strong className="font-mono ios-accent-text">
                {effectivePrice !== null ? formatUzs(effectivePrice) : '—'}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 ios-accent-text">
              <span>Buyurtma xulosasi</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>

        {/* Right: Sticky Checkout & Order Receipt Module */}
        <aside id="checkout-summary" ref={checkoutRef} className="lg:col-span-5 lg:sticky lg:top-24 space-y-4 min-w-0 scroll-mt-20">
          <div className="ios-widget p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--cream-border)] pb-4">
              <h3 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                Buyurtma xulosasi
              </h3>
              <span className="font-mono text-xs text-stone-500 dark:text-stone-400 truncate">
                {currentRequestId}
              </span>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-4">
                <span className="text-stone-500 dark:text-stone-400 shrink-0">Mahsulot</span>
                <span className="font-semibold text-stone-900 dark:text-stone-100 text-right break-words min-w-0">
                  {summaryTitle}
                </span>
              </div>

              {(activeProduct === 'stars' ||
                activeProduct === 'premium' ||
                activeProduct === 'gift' ||
                activeProduct === 'nft' ||
                (activeProduct === 'custom' && selectedCustomOffer?.requiresRecipient)) && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-stone-400 shrink-0">Qabul qiluvchi</span>
                  <span className="font-mono text-xs text-stone-900 dark:text-stone-100 break-all text-right">
                    {normalizeTelegramUsername(username)
                      ? `@${normalizeTelegramUsername(username)}`
                      : 'Kiritilmagan'}
                  </span>
                </div>
              )}

              {activeProduct === 'post_stars' && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-stone-400 shrink-0">Post havolasi</span>
                  <span className="font-mono text-xs text-stone-900 dark:text-stone-100 truncate max-w-[200px]">
                    {normalizePostLink(postLink) || 'Kiritilmagan'}
                  </span>
                </div>
              )}

              {activeProduct === 'donat' && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-stone-400 shrink-0">Player ID</span>
                  <span className="font-mono text-xs text-stone-900 dark:text-stone-100">
                    {playerId || 'Kiritilmagan'}
                  </span>
                </div>
              )}

              {/* Promo Code Box */}
              <div className="pt-3 border-t border-[var(--cream-border)] space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Tag className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Promo-kod"
                      data-testid="promo-code-input"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Promo-kod"
                      className="w-full min-h-[40px] pl-8 pr-2.5 rounded-[12px] border border-[var(--cream-border)] bg-[var(--cream-subtle)] dark:bg-[#0D0E12] text-stone-900 dark:text-stone-100 font-mono text-[16px] sm:text-xs uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="promo-apply-btn"
                    onClick={() => setAppliedPromoCode(promoInput.trim().toUpperCase())}
                    className="ios-tap min-h-[40px] px-3.5 rounded-[12px] ios-track text-xs font-semibold text-stone-800 dark:text-stone-100 shrink-0"
                  >
                    Qo‘llash
                  </button>
                </div>
                {appliedPromoCode && promoDiscount > 0 && (
                  <p data-testid="promo-discount-badge" className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                    <span>Promo-kod ({appliedPromoCode}):</span>
                    <span className="font-mono tabular-nums">-{formatUzs(promoDiscount)}</span>
                  </p>
                )}
                {appliedPromoCode && promoError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {promoError}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[var(--cream-border)] flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-stone-700 dark:text-stone-300">
                  Jami to‘lov
                </span>
                <div className="text-right">
                  {promoDiscount > 0 && originalSellPrice && (
                    <span className="block font-mono text-xs line-through text-stone-400 tabular-nums">
                      {formatUzs(originalSellPrice)}
                    </span>
                  )}
                  <span className="font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                    {quoteLoading && effectivePrice === null
                      ? 'Hisoblanmoqda...'
                      : effectivePrice !== null
                        ? formatUzs(effectivePrice)
                        : '—'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-3 border-t border-[var(--cream-border)] text-xs text-stone-500 dark:text-stone-400">
              <ShieldCheck className="w-4 h-4 ios-accent-text shrink-0 mt-0.5" />
              <span>
                Narx himoyasi (max_price) va takrorlanmas request_id yoqilgan — pul ikki marta yechilmaydi.
              </span>
            </div>

            {quoteError ? (
              <p className="text-xs text-rose-700 dark:text-rose-400 font-medium">
                {quoteError}
              </p>
            ) : (
              validationError && (
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                  {validationError}
                </p>
              )
            )}

            <button
              type="button"
              disabled={Boolean(validationError || quoteError) || purchasing || effectivePrice === null}
              onClick={() => void executeBuy(false)}
              className="ios-tap w-full min-h-[48px] rounded-[14px] ios-accent-bg disabled:bg-stone-200 disabled:text-stone-500 dark:disabled:bg-stone-800 dark:disabled:text-stone-500 font-semibold text-sm flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--season-accent)]"
            >
              {purchasing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Buyurtma bajarilmoqda...</span>
                </>
              ) : (
                <>
                  <span>Xaridni tasdiqlash</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {/* Error State with Actionable Recovery */}
            {purchaseError && (
              <div
                role="alert"
                className="p-4 rounded-[16px] bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2"
              >
                <div className="flex items-start gap-2 text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold">
                      {purchaseError.guidance?.title || 'Xarid amalga oshmadi'}
                    </p>
                    <p>{purchaseError.message}</p>
                  </div>
                </div>
                {purchaseError.guidance?.retryableSameRequestId && (
                  <button
                    type="button"
                    onClick={() => void executeBuy(true)}
                    className="ios-tap mt-2 min-h-[38px] px-3.5 py-1.5 rounded-[12px] bg-rose-700 text-white text-xs font-medium hover:bg-rose-800"
                  >
                    O‘sha so‘rov bilan qayta urinish
                  </button>
                )}
              </div>
            )}

            {/* Receipt State */}
            {activeReceipt && (
              <div
                data-testid="order-receipt"
                className="p-4 rounded-[16px] bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                    {['processing', 'checking'].includes(activeReceipt.order.status) ? (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="text-sm font-semibold">
                      Buyurtma #{activeReceipt.order.number}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-medium text-stone-700 dark:text-stone-300">
                    {activeReceipt.order.status}
                  </span>
                </div>

                <p className="text-xs text-stone-700 dark:text-stone-300">
                  {activeReceipt.order.title} ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatUzs(activeReceipt.sellPrice)}
                  </span>
                </p>

                {activeReceipt.order.product === 'number' && activeReceipt.order.phone && (
                  <div className="p-3 rounded-[14px] bg-[var(--cream-surface)] border border-emerald-200/80 dark:border-stone-700 space-y-2">
                    <p className="text-xs text-stone-500">Berilgan raqam:</p>
                    <p className="font-mono text-base font-bold text-stone-900 dark:text-stone-100 select-all break-all">
                      {activeReceipt.order.phone}
                    </p>
                    <button
                      type="button"
                      disabled={codeLoading}
                      onClick={() => void handleGetNumberCode(activeReceipt.order.id)}
                      className="ios-tap w-full min-h-[40px] rounded-[12px] ios-accent-bg text-xs font-semibold"
                    >
                      {codeLoading ? 'Tekshirilmoqda...' : 'Kirish kodini olish'}
                    </button>
                    {codeMessage && (
                      <p className="text-xs font-medium ios-accent-text break-words">
                        {codeMessage}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={onNavigateOrders}
                  className="text-xs font-semibold ios-accent-text hover:underline"
                >
                  Buyurtmalar bo‘limida kuzatish →
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
