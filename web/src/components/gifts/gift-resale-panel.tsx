import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Check, ChevronDown, ShoppingBag, Star, Tag } from "@/components/icons";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { GiftDesign, GiftMarketItem } from "@/lib/types";
import { GiftBackdrop } from "./gift-art";
import { GiftImage, giftArtProps } from "./gift-image";
import { GiftResaleItem } from "./gift-resale-item";
import styles from "./gift-design-panel.module.css";

const properties = ["model", "backdrop", "symbol"] as const;
type Property = typeof properties[number];
type Sort = "price-asc" | "recent" | "number";
const pageSize = 40;

export function GiftResalePanel({ design, balance }: { design: GiftDesign; balance: number }) {
  const { locale, t } = useLocale();
  const ru = locale === "ru";
  const labels = { model: t("Model"), backdrop: ru ? "Фон" : "Backdrop", symbol: ru ? "Символ" : "Symbol" };
  const sorts: Record<Sort, string> = {
    "price-asc": ru ? "Цена" : "Price", recent: ru ? "Дата" : "Date", number: ru ? "Номер" : "Number"
  };
  const [sort, setSort] = useState<Sort>("price-asc");
  const [filters, setFilters] = useState<Record<Property, string[]>>({ model: [], backdrop: [], symbol: [] });
  const [selected, setSelected] = useState<GiftMarketItem | null>(null);
  const lastTile = useRef<HTMLButtonElement | null>(null);
  const fallbackFocus = useRef<HTMLButtonElement | null>(null);
  const filtered = properties.some((key) => filters[key].length > 0);
  const resale = useInfiniteQuery({
    queryKey: ["gift-resale", design.slug, sort, filters],
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) => api.giftResale(design.slug, { sort, ...filters, offset: pageParam, limit: pageSize }),
    getNextPageParam: (last, _pages, offset) => {
      const next = offset + last.items.length;
      return last.items.length && next < last.total ? next : undefined;
    }
  });
  const page = resale.data?.pages[0];
  const lots = resale.data?.pages.flatMap((part) => part.items) ?? [];
  // Updates between page requests may shift an item across a page boundary.
  const uniqueLots = [...new Map(lots.map((lot) => [lot.gift_id, lot])).values()];
  function toggle(key: Property, value: string) {
    setFilters((current) => {
      const values = current[key];
      return { ...current, [key]: values.includes(value) ? values.filter((name) => name !== value) : [...values, value].sort() };
    });
  }
  return (
    <>
      <div className={styles.filters} aria-label={ru ? "Сортировка и фильтры" : "Sort and filter"}>
        <Menu.Root modal={false}>
          <Menu.Trigger ref={fallbackFocus} className={styles.filter}><Tag size={15} />{sorts[sort]}<ChevronDown size={13} /></Menu.Trigger>
          <Menu.Portal><Menu.Content className={styles.menu} sideOffset={5} collisionPadding={12} align="start">
            <Menu.RadioGroup value={sort} onValueChange={(value) => setSort(value as Sort)}>
              {(Object.keys(sorts) as Sort[]).map((key) => (
                <Menu.RadioItem className={styles.menuItem} key={key} value={key}>
                  {sorts[key]}<Menu.ItemIndicator><Check size={15} /></Menu.ItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Content></Menu.Portal>
        </Menu.Root>
        {properties.map((key) => (
          <Menu.Root key={key} modal={false}>
            <Menu.Trigger className={styles.filter} data-active={filters[key].length > 0}>
              {labels[key]}{filters[key].length > 0 && <b>{filters[key].length}</b>}<ChevronDown size={13} />
            </Menu.Trigger>
            <Menu.Portal><Menu.Content className={styles.menu} aria-label={labels[key]} sideOffset={5} collisionPadding={12} align="start">
              {page?.facets[key].map(({ name, count }) => (
                <Menu.CheckboxItem key={name} className={styles.menuItem} checked={filters[key].includes(name)}
                  onSelect={(event) => event.preventDefault()} onCheckedChange={() => toggle(key, name)}>
                  <span>{name}</span><small>{count.toLocaleString(locale)}</small>
                  <Menu.ItemIndicator><Check size={15} /></Menu.ItemIndicator>
                </Menu.CheckboxItem>
              ))}
              {!page?.facets[key].length && <span className={styles.menuNote}>{resale.isPending ? t("Loading…") : (ru ? "Нет вариантов" : "No variants")}</span>}
            </Menu.Content></Menu.Portal>
          </Menu.Root>
        ))}
      </div>
      {filtered && (
        <button type="button" className={styles.clear} onClick={() => setFilters({ model: [], backdrop: [], symbol: [] })}>
          {ru ? "Сбросить фильтры" : "Clear filters"}
        </button>
      )}
      <p className="sr-only" role="status">{page && `${ru ? "Найдено" : "Matching listings"}: ${page.total}`}</p>
      {resale.isPending || resale.isPlaceholderData ? (
        <p className={styles.empty} role="status">{t("Loading…")}</p>
      ) : resale.isError && !page ? (
        <div className={styles.empty} role="alert">{resale.error.message}
          <button type="button" className={styles.secondary} onClick={() => void resale.refetch()}>{t("Retry")}</button>
        </div>
      ) : uniqueLots.length === 0 ? (
        <div className={styles.empty}><ShoppingBag size={27} />
          {filtered ? (ru ? "Нет лотов с такими свойствами" : "No listings match these properties")
            : (ru ? "Этот подарок пока не выставлен на продажу" : "No one has listed this gift yet")}
        </div>
      ) : (
        <ul className={styles.grid}>
          {uniqueLots.map((item) => (
            <li key={item.gift_id}>
              <button type="button" className={styles.lot} aria-haspopup="dialog"
                aria-label={`${item.name} #${item.serial_number} · ${item.price_stars} Stars`}
                onClick={(event) => { lastTile.current = event.currentTarget; setSelected(item); }}>
                <GiftBackdrop design={item.design_slug} pattern={item.symbol} accent={item.accent}
                  backdropEdge={item.backdrop_edge} tile={24} className={styles.tileBackdrop}>
                  <span className={styles.ribbon}>#{item.serial_number.toLocaleString(locale)}</span>
                  <GiftImage {...giftArtProps(item)} bare size={84} rounded="" animate="hover" className={styles.tileArt} />
                  <span className={styles.price}><Star size={14} weight="fill" />{item.price_stars.toLocaleString(locale)}</span>
                </GiftBackdrop>
              </button>
            </li>
          ))}
        </ul>
      )}
      {resale.isFetchNextPageError && <p className={styles.error} role="alert">{resale.error.message}</p>}
      {resale.hasNextPage && (
        <button type="button" className={styles.secondary} disabled={resale.isFetchingNextPage} onClick={() => void resale.fetchNextPage()}>
          {resale.isFetchingNextPage ? t("Loading…") : ru ? "Показать ещё" : "Show more"}
        </button>
      )}
      <Dialog.Root open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        {selected && (
          <GiftResaleItem key={selected.gift_id} item={selected} design={design} balance={balance}
            onClose={() => setSelected(null)} restoreFocus={() => {
              const trigger = lastTile.current?.isConnected ? lastTile.current : fallbackFocus.current;
              trigger?.focus();
            }} />
        )}
      </Dialog.Root>
    </>
  );
}
