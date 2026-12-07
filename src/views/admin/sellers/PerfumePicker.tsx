import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'

import type { AdminProduct } from '@/@types/admin'
import { Badge, Input, Popover } from '@/components/ui'
import { FIELD_BASE_CLASS, FIELD_LABEL_CLASS } from '@/components/ui/field.styles'
import { cn } from '@/utils/cn'
import { useDebouncedValue } from '@/utils/hooks/useDebouncedValue'
import { useAdminProducts } from '@/views/admin/hooks/useAdminProducts'

import { DataState, SellerPagination } from './SellerShared'
import { sellerApi, usd, useSellerData, type Offer } from './seller-api'

const PICKER_PAGE_SIZE = 20

function OfferPriceBadge({ product, offers }: { product: AdminProduct; offers: Offer[] }) {
    const variantIds = product.variants.length ? product.variants.map(({ id }) => id) : ['']
    const prices = offers
        .filter(
            ({ productId, variantId }) =>
                productId === product.id && variantIds.includes(variantId),
        )
        .map(({ costCents }) => costCents)
    if (prices.length === 0)
        return (
            <Badge size="sm" tone="neutral">
                Sin precio
            </Badge>
        )

    const partial = prices.length < variantIds.length
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    return (
        <Badge size="sm" tone={partial ? 'butter' : 'blush'}>
            {partial ? `${prices.length} de ${variantIds.length} · ` : 'Asignado · '}
            {min === max ? usd(min) : `${usd(min)} – ${usd(max)}`}
        </Badge>
    )
}

export function PerfumePicker({
    sellerId,
    selected,
    onSelect,
}: {
    sellerId: string
    selected: Pick<AdminProduct, 'id' | 'name'> | null
    onSelect: (product: AdminProduct) => void
}) {
    const [open, setOpen] = useState(false)
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [activeId, setActiveId] = useState<string | null>(null)
    const trigger = useRef<HTMLButtonElement>(null)
    const searchInput = useRef<HTMLInputElement>(null)
    const labelId = useId()
    const valueId = useId()
    const panelId = useId()
    const listId = useId()
    const term = useDebouncedValue(search.trim())
    const waiting = term !== search.trim()
    const result = useAdminProducts(
        { search: term, page, pageSize: PICKER_PAGE_SIZE },
        open && !waiting,
    )
    const loading = waiting || result.isPending || result.isPlaceholderData
    const products = loading || result.isError ? [] : (result.data?.items ?? [])
    const prices = useSellerData<Offer[]>(
        sellerApi.offerPrices(sellerId, products.map(({ id }) => id).sort()),
        open && products.length > 0,
    )
    const activeIndex = products.findIndex(({ id }) => id === activeId)
    const optionId = (id: string) => `${listId}-${id}`

    function choose(product: AdminProduct) {
        onSelect(product)
        setOpen(false)
        trigger.current?.focus()
    }

    function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
        if (!products.length || event.nativeEvent.isComposing) return
        if (event.key === 'Enter') {
            const product = products[Math.max(activeIndex, 0)]
            if (product) {
                event.preventDefault()
                choose(product)
            }
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const index =
                event.key === 'ArrowDown'
                    ? Math.min(activeIndex + 1, products.length - 1)
                    : activeIndex < 0
                      ? products.length - 1
                      : Math.max(activeIndex - 1, 0)
            const product = products[index]
            if (product) {
                setActiveId(product.id)
                document.getElementById(optionId(product.id))?.scrollIntoView({ block: 'nearest' })
            }
        }
    }

    return (
        <div className="flex flex-col gap-1.5">
            <span id={labelId} className={FIELD_LABEL_CLASS}>
                Perfume
            </span>
            <button
                ref={trigger}
                type="button"
                className={cn(
                    FIELD_BASE_CLASS,
                    'flex h-11 items-center justify-between gap-3 rounded-xl px-4 text-left',
                )}
                aria-labelledby={`${labelId} ${valueId}`}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => {
                    if (!open) {
                        setSearch('')
                        setPage(1)
                        setActiveId(null)
                    }
                    setOpen(!open)
                }}
            >
                <span id={valueId} className={cn('truncate', !selected && 'text-fg-muted')}>
                    {selected?.name ?? 'Selecciona un perfume'}
                </span>
                <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4 shrink-0 text-fg-soft', open && 'rotate-180')}
                />
            </button>
            <Popover
                open={open}
                anchorRef={trigger}
                onClose={() => setOpen(false)}
                id={panelId}
                role="dialog"
                aria-label="Seleccionar perfume"
                align="start"
                matchAnchorWidth
                sheetOnMobile
                trapFocus
                className="space-y-2 p-3"
            >
                <Input
                    ref={searchInput}
                    label="Buscar perfume"
                    hideLabel
                    placeholder="Buscar perfume"
                    autoFocus
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-activedescendant={
                        activeIndex >= 0 && activeId ? optionId(activeId) : undefined
                    }
                    value={search}
                    onChange={(event) => {
                        setSearch(event.target.value)
                        setPage(1)
                        setActiveId(null)
                    }}
                    onKeyDown={handleSearchKey}
                />
                <ul
                    id={listId}
                    role="listbox"
                    aria-label="Perfumes"
                    className="scroll-soft max-h-64 space-y-1 overflow-y-auto"
                >
                    {products.map((product) => (
                        <li
                            id={optionId(product.id)}
                            key={product.id}
                            role="option"
                            aria-selected={product.id === selected?.id}
                            className={cn(
                                'flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm break-words text-fg hover:bg-elevated',
                                product.id === activeId && 'bg-elevated',
                                product.id === selected?.id && 'text-accent',
                            )}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => choose(product)}
                        >
                            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                                <span className="min-w-0">{product.name}</span>
                                {prices.data && !prices.isFetching && !prices.isError ? (
                                    <OfferPriceBadge product={product} offers={prices.data} />
                                ) : null}
                            </div>
                            {product.id === selected?.id ? (
                                <Check aria-hidden="true" className="size-4 shrink-0" />
                            ) : null}
                        </li>
                    ))}
                </ul>
                {loading ? (
                    <p role="status" className="px-3 pb-2 text-sm text-fg-soft">
                        Buscando perfumes…
                    </p>
                ) : null}
                {!loading && result.isError ? <DataState error={result.error} /> : null}
                {products.length > 0 && prices.isFetching && !prices.data ? (
                    <p role="status" className="px-3 pb-2 text-sm text-fg-soft">
                        Consultando precios asignados…
                    </p>
                ) : null}
                {products.length > 0 && prices.isError ? (
                    <p role="status" className="px-3 pb-2 text-sm text-fg-soft">
                        No pudimos cargar los precios asignados.
                    </p>
                ) : null}
                {!loading && !result.isError && !products.length ? (
                    <p role="status" className="px-3 pb-2 text-sm text-fg-soft">
                        No encontramos perfumes con esa búsqueda.
                    </p>
                ) : null}
                {!loading && !result.isError && result.data ? (
                    <SellerPagination
                        page={page}
                        totalPages={result.data.totalPages}
                        onPage={(next) => {
                            setPage(next)
                            setActiveId(null)
                            searchInput.current?.focus()
                        }}
                    />
                ) : null}
            </Popover>
        </div>
    )
}
