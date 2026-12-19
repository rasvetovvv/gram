"use client";

import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "framer-motion";
import { Gift as GiftIcon, RefreshCw, Search, SlidersHorizontal, X } from "@/components/icons";
import { useId, useState } from "react";
import { api, type GiftCatalogScope, type GiftCatalogSort } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftModel } from "@/lib/types";
import { GiftArtCredit } from "./gift-art-credit";
import { CatalogTile, CompactCatalogTile } from "./gift-catalog-tile";
import { GiftAuctionGrid } from "./gift-auction-grid";
import styles from "./gift-catalog.module.css";

// «Аукционы» is not a catalogue scope: it lists running lots, not designs.
type Scope = GiftCatalogScope | "auctions" | "regular";

const SCOPES: { value: Scope; en: string; ru: string }[] = [
  { value: "all", en: "All", ru: "Все" },
  { value: "regular", en: "Regular gifts", ru: "Обычные" },
  { value: "market", en: "On the market", ru: "На маркете" },
  { value: "limited", en: "Limited", ru: "Лимитированные" },
  { value: "auctions", en: "Auctions", ru: "Аукционы" },
  { value: "resale", en: "Available secondhand", ru: "Купить с рук" },
  { value: "available", en: "In stock", ru: "В наличии" }
];

const SORTS: { value: GiftCatalogSort; en: string; ru: string }[] = [
  { value: "position", en: "Featured", ru: "Рекомендуемые" },
  { value: "price-asc", en: "Cheapest", ru: "Сначала дешевле" },
  { value: "price-desc", en: "Priciest", ru: "Сначала дороже" },
  { value: "rarity", en: "By rarity", ru: "По редкости" },
  { value: "supply", en: "Low supply", ru: "По тиражу" }
];

/**
 * The storefront: scope chips, category shelves, search, sort, and the grid.
 *
 * Filtering is a server query rather than a client filter, because the catalogue is the source
 * of scarcity — how many are left and what a design resells for cannot be derived on the client
 * without shipping every listing to it.
 */
export function GiftCatalogBrowser({
  balance,
  compact = false,
  pendingSlug,
  onPick
}: {
  balance: number;
  compact?: boolean;
  pendingSlug?: string | null;
  onPick: (model: GiftModel) => void;
}) {
  const reduceMotion = useReducedMotion();
  const { locale } = useLocale();
  const ru = locale === "ru";
  const filtersId = useId();
  const [scope, setScope] = useState<Scope>("all");
  const auctions = scope === "auctions";
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<GiftCatalogSort>("position");
  const [sortOpen, setSortOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtered = Boolean(category || query || sort !== "position");

  const categories = useQuery({
    queryKey: ["gift-categories"],
    queryFn: api.giftCategories,
    enabled: !compact || filtersOpen
  });
  const catalog = useQuery({
    queryKey: ["gift-catalog", scope, category, query, sort],
    queryFn: () =>
      api.giftCatalog({
        scope: scope === "auctions" || scope === "regular" ? "all" : scope,
        category: scope === "regular" ? "regular" : category ?? undefined,
        q: query, sort
      }),
    enabled: !auctions
  });
  const models = catalog.data ?? [];

  return (
    <>
      <div className={compact ? styles.toolbar : undefined}>
        <div className={compact ? styles.scopes : "mt-4 flex flex-wrap gap-2"}>
          {SCOPES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setScope(item.value)}
              aria-pressed={scope === item.value}
              className={compact ? styles.scope : "min-h-9 rounded-full border-0 px-3.5 text-[13px] font-bold transition-colors"}
              style={
                compact ? undefined : scope === item.value
                  ? { background: "#ffffff", color: "#000000" }
                  : { background: "#1a1a1f", color: "var(--muted)" }
              }
            >
              {item[locale]}
            </button>
          ))}
        </div>
        {compact && (
          <button
            type="button"
            className={styles.filtersToggle}
            data-active={filtered || filtersOpen}
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            aria-label={ru ? "Фильтры каталога" : "Catalog filters"}
            title={ru ? "Фильтры каталога" : "Catalog filters"}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={16} />
          </button>
        )}
      </div>

      <div hidden={compact && !filtersOpen} id={filtersId}>
        {categories.data?.length ? (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setCategory(null)}
              aria-pressed={category === null}
              className="min-h-8 flex-none rounded-full border-0 px-3 text-[12px] font-bold transition-colors"
              style={
                category === null
                  ? { background: "rgba(143,125,255,.22)", color: "var(--identity)" }
                  : { background: "#141419", color: "var(--dim)" }
              }
            >
              {ru ? "Все категории" : "All categories"}
            </button>
            {categories.data.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setCategory(category === item.key ? null : item.key)}
                aria-pressed={category === item.key}
                className="min-h-8 flex-none rounded-full border-0 px-3 text-[12px] font-bold transition-colors"
                style={
                  category === item.key
                    ? { background: "rgba(143,125,255,.22)", color: "var(--identity)" }
                    : { background: "#141419", color: "var(--dim)" }
                }
              >
                {item.label} · {item.count}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-2 flex items-center gap-2">
          <label className="flex min-h-10 flex-1 items-center gap-2 rounded-full bg-[#141419] px-3">
            <Search size={16} className="flex-none text-[var(--dim)]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={ru ? "Найти подарок" : "Find a gift"}
              aria-label={ru ? "Поиск по каталогу" : "Search the catalog"}
              maxLength={60}
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--dim)]"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={ru ? "Очистить поиск" : "Clear search"}
                className="grid size-6 flex-none place-items-center rounded-full border-0 bg-[#22222a] text-[var(--muted)]"
              >
                <X size={13} />
              </button>
            ) : null}
          </label>
          <button
            type="button"
            onClick={() => setSortOpen((open) => !open)}
            aria-expanded={sortOpen}
            aria-label={ru ? "Сортировка" : "Sort"}
            className="grid size-10 flex-none place-items-center rounded-full border-0 bg-[#141419] text-[var(--muted)]"
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>

        {sortOpen ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {SORTS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setSort(item.value);
                  setSortOpen(false);
                }}
                aria-pressed={sort === item.value}
                className="min-h-8 rounded-full border-0 px-3 text-[12px] font-bold"
                style={
                  sort === item.value
                    ? { background: "#ffffff", color: "#000000" }
                    : { background: "#1a1a1f", color: "var(--muted)" }
                }
              >
                {item[locale]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {auctions ? (
        <GiftAuctionGrid />
      ) : catalog.isLoading ? (
        <div className={compact ? styles.grid : "mt-4 grid grid-cols-3 gap-2 sm:gap-3"} aria-busy="true">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((item) => (
            <div key={item} className={compact ? `skeleton ${styles.tile}` : "skeleton aspect-[4/5] rounded-[20px]"} />
          ))}
        </div>
      ) : catalog.isError ? (
        <div className="empty-state">
          <RefreshCw className="mx-auto mb-3 text-[var(--danger)]" />
          <p className="font-bold text-white">{ru ? "Не удалось загрузить каталог" : "Couldn’t load the catalog"}</p>
          <p className="text-sm">{catalog.error.message}</p>
          <button className="quiet-button mt-3" onClick={() => catalog.refetch()}>
            <RefreshCw size={16} />
            {ru ? "Повторить" : "Retry"}
          </button>
        </div>
      ) : models.length ? (
        <>
          {!compact && (
            <p className="mb-0 mt-3 px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--faint)]">
              {ru ? `Дизайны · ${models.length}` : `${models.length} ${models.length === 1 ? "design" : "designs"}`}
            </p>
          )}
          <div className={compact ? styles.grid : "mt-2 grid grid-cols-3 gap-2 sm:gap-3"}>
            {models.map((model, index) => compact ? (
              <CompactCatalogTile
                key={model.slug}
                model={model}
                locale={locale}
                pending={pendingSlug === model.slug}
                onBuy={() => onPick(model)}
              />
            ) : (
              <CatalogTile
                key={model.slug}
                model={model}
                index={index}
                balance={balance}
                reduceMotion={Boolean(reduceMotion)}
                pending={pendingSlug === model.slug}
                onBuy={() => onPick(model)}
              />
            ))}
          </div>
          <GiftArtCredit className="mt-4" />
        </>
      ) : (
        <div className="empty-state">
          <GiftIcon className="mx-auto mb-3 text-[var(--stars)]" />
          <p className="font-bold text-white">{ru ? "Подарки не найдены" : "Nothing in this collection yet"}</p>
          <button
            className="quiet-button mt-3"
            onClick={() => {
              setScope("all");
              setCategory(null);
              setQuery("");
              setSort("position");
            }}
          >
            {ru ? "Показать все" : "Show all"}
          </button>
        </div>
      )}
    </>
  );
}
