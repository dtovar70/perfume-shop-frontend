import { useRef, useState, type FormEvent } from 'react'

import type { AdminProduct } from '@/@types/admin'
import { Alert, Badge, Button, Input, Select, Textarea } from '@/components/ui'
import { getErrorMessage } from '@/services/errors'
import { useBanks } from '@/utils/hooks/useBanks'
import { useAdminProduct } from '@/views/admin/hooks/useAdminProducts'

import { AssignedOffers } from './AssignedOffers'
import { CopyOffersDialog } from './CopyOffersDialog'
import { PerfumePicker } from './PerfumePicker'
import {
    ActionDialog,
    Balances,
    BankReferenceInput,
    BolivarAmountInput,
    DataState,
    PaymentDetails,
    PayoutHistory,
    SaleDetails,
    SellerPagination,
    SellerSection,
    SellerSuccessNotice,
} from './SellerShared'
import {
    sellerApi,
    usd,
    sellerPath,
    useSellerData,
    useSellerWrite,
    type Offer,
    type OfferCopySummary,
    type SaleStatus,
    type SellerDetails,
    type SellerPage,
    type SellerSale,
    type SellerSummary,
} from './seller-api'

function PriceForm({
    sellerId,
    productId,
    variantId,
    name,
    retailCents,
    offer,
    enabled,
}: {
    sellerId: string
    productId: string
    variantId: string
    name: string
    retailCents: number
    offer?: Offer
    enabled: boolean
}) {
    const mutation = useSellerWrite((costCents: number | null) =>
        sellerApi.saveOffer(sellerId, { productId, variantId, costCents }),
    )
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (mutation.isPending) return
        const value = String(new FormData(event.currentTarget).get('price') ?? '')
        if (value !== '') mutation.mutate(Math.round(Number(value) * 100))
    }

    return (
        <form className="space-y-2 rounded-2xl border border-line p-4" onSubmit={submit}>
            <h4 className="font-semibold text-fg">{name}</h4>
            <p className="text-sm text-fg-soft">
                Público {usd(retailCents)} ·{' '}
                {offer ? `Asignado a ${usd(offer.costCents)}` : 'Sin asignar'}
            </p>
            {offer && offer.costCents >= retailCents ? (
                <Alert tone="info">
                    Actualiza el precio del vendedor para volver a habilitar esta asignación.
                </Alert>
            ) : null}
            <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                    key={offer?.costCents ?? 'unassigned'}
                    name="price"
                    label="Precio del vendedor (USD)"
                    type="number"
                    step="0.01"
                    min={0}
                    max={Math.max(0, (retailCents - 1) / 100)}
                    defaultValue={offer === undefined ? '' : (offer.costCents / 100).toFixed(2)}
                    required
                    disabled={!enabled || mutation.isPending || retailCents <= 0}
                />
                <div className="grid gap-2 sm:flex sm:h-11 sm:items-center">
                    <Button
                        type="submit"
                        size="sm"
                        isLoading={mutation.isPending}
                        disabled={!enabled || mutation.isPending || retailCents <= 0}
                    >
                        Guardar precio
                    </Button>
                    {offer ? (
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => mutation.mutate(null)}
                            disabled={mutation.isPending}
                        >
                            Quitar acceso
                        </Button>
                    ) : null}
                </div>
            </div>
            {mutation.error ? (
                <Alert>{getErrorMessage(mutation.error, 'No pudimos actualizar el precio.')}</Alert>
            ) : null}
            {mutation.isSuccess ? (
                <SellerSuccessNotice onDismiss={mutation.reset}>
                    Asignación actualizada.
                </SellerSuccessNotice>
            ) : null}
        </form>
    )
}

function ProductOffers({ seller, product }: { seller: SellerSummary; product: AdminProduct }) {
    const result = useSellerData<Offer[]>(
        `${sellerPath(seller.id)}/offers/${encodeURIComponent(product.id)}`,
    )
    if (result.isError || !result.data) return <DataState error={result.error} />
    const offers = result.data
    const items = product.variants.length
        ? product.variants
        : [{ id: '', label: product.name, priceDelta: 0 }]
    return (
        <div className="space-y-3">
            {!product.isActive ? (
                <Alert tone="info">Este perfume está oculto en el catálogo.</Alert>
            ) : null}
            {items.map((item) => (
                <PriceForm
                    key={item.id}
                    sellerId={seller.id}
                    productId={product.id}
                    variantId={item.id}
                    name={item.label}
                    retailCents={
                        Math.round(product.price * 100) + Math.round(item.priceDelta * 100)
                    }
                    offer={offers.find(({ variantId }) => variantId === item.id)}
                    enabled={product.isActive && seller.isActive && seller.role === 'SELLER'}
                />
            ))}
        </div>
    )
}

function Offers({ seller }: { seller: SellerSummary }) {
    const [selected, setSelected] = useState<Pick<AdminProduct, 'id' | 'name'> | null>(null)
    const [copyOpen, setCopyOpen] = useState(false)
    const [copied, setCopied] = useState<(OfferCopySummary & { destinationName: string }) | null>(
        null,
    )
    const editor = useRef<HTMLDivElement>(null)
    const product = useAdminProduct(selected?.id ?? '')

    return (
        <SellerSection title="Perfumes y precios">
            <div ref={editor} className="scroll-mt-20 space-y-4">
                <PerfumePicker sellerId={seller.id} selected={selected} onSelect={setSelected} />
                {selected && (product.isError || !product.data) ? (
                    <DataState error={product.error} />
                ) : null}
                {product.data ? (
                    <ProductOffers key={product.data.id} seller={seller} product={product.data} />
                ) : null}
            </div>
            <AssignedOffers
                sellerId={seller.id}
                onCopy={
                    seller.isActive && seller.role === 'SELLER'
                        ? () => {
                              setCopied(null)
                              setCopyOpen(true)
                          }
                        : undefined
                }
                onEdit={({ productId, productName }) => {
                    setSelected({ id: productId, name: productName })
                    editor.current?.scrollIntoView({ block: 'start' })
                    editor.current?.querySelector('button')?.focus({ preventScroll: true })
                }}
            />
            {copied ? (
                <SellerSuccessNotice onDismiss={() => setCopied(null)}>
                    Copia a {copied.destinationName} completada. {copied.added} nuevas ·{' '}
                    {copied.updated} precios actualizados.
                </SellerSuccessNotice>
            ) : null}
            {copyOpen ? (
                <CopyOffersDialog
                    source={seller}
                    onClose={() => setCopyOpen(false)}
                    onSaved={(summary, destinationName) => {
                        setCopyOpen(false)
                        setCopied({ ...summary, destinationName })
                    }}
                />
            ) : null}
        </SellerSection>
    )
}

function ReviewDialog({
    sale,
    status,
    onClose,
    onSaved,
}: {
    sale: SellerSale
    status: 'approved' | 'rejected'
    onClose: () => void
    onSaved: () => void
}) {
    const mutation = useSellerWrite((reason?: string) =>
        sellerApi.review(sale.id, { paymentVersion: sale.paymentVersion, status, reason }),
    )
    const approving = status === 'approved'

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (mutation.isPending) return
        const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
        mutation.mutate(approving ? undefined : reason, { onSuccess: onSaved })
    }

    return (
        <ActionDialog
            title={approving ? 'Aprobar venta' : 'Rechazar venta'}
            onClose={onClose}
            busy={mutation.isPending}
        >
            <form className="space-y-4" onSubmit={submit}>
                <SaleDetails sale={sale} />
                <Alert tone="info">
                    {approving
                        ? `Confirma que el Pago Móvil entró a la cuenta de la tienda. Se acreditarán ${usd(sale.gainCents)} al vendedor.`
                        : 'El rechazo libera las unidades. Si se entregaron al cliente, verifica su devolución antes de confirmar.'}
                </Alert>
                {approving ? null : (
                    <Textarea name="reason" label="Motivo de rechazo" maxLength={500} required />
                )}
                {mutation.error ? (
                    <Alert>{getErrorMessage(mutation.error, 'No pudimos revisar la venta.')}</Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
                        Cerrar
                    </Button>
                    <Button
                        type="submit"
                        variant={approving ? 'primary' : 'danger'}
                        isLoading={mutation.isPending}
                    >
                        {approving ? 'Confirmar aprobación' : 'Confirmar rechazo'}
                    </Button>
                </div>
            </form>
        </ActionDialog>
    )
}

function Reviews({ sellerId }: { sellerId: string }) {
    const [page, setPage] = useState(1)
    const [status, setStatus] = useState<SaleStatus | 'all'>('pending')
    const [review, setReview] = useState<{
        sale: SellerSale
        status: 'approved' | 'rejected'
    } | null>(null)
    const [success, setSuccess] = useState('')
    const base = sellerPath(sellerId)
    const result = useSellerData<SellerPage<SellerSale>>(
        sellerApi.sales(base, page, status === 'all' ? undefined : status),
    )
    const { banks } = useBanks()
    return (
        <SellerSection title="Reportes de ventas">
            <Select
                label="Estado"
                options={[
                    { value: 'pending', label: 'En revisión' },
                    { value: 'approved', label: 'Aprobadas' },
                    { value: 'rejected', label: 'Rechazadas' },
                    { value: 'all', label: 'Todas' },
                ]}
                value={status}
                onChange={(event) => {
                    setStatus(event.target.value as typeof status)
                    setPage(1)
                }}
            />
            {success ? (
                <SellerSuccessNotice onDismiss={() => setSuccess('')}>
                    {success}
                </SellerSuccessNotice>
            ) : null}
            {result.isError || !result.data ? (
                <DataState error={result.error} />
            ) : (
                <>
                    {result.data.items.length === 0 ? (
                        <p className="text-sm text-fg-soft">No hay reportes con este estado.</p>
                    ) : (
                        <ul className="space-y-3">
                            {result.data.items.map((sale) => (
                                <li
                                    key={sale.id}
                                    className="space-y-3 rounded-2xl border border-line p-4"
                                >
                                    <SaleDetails
                                        sale={sale}
                                        bankName={
                                            banks.find(({ code }) => code === sale.bankCode)?.name
                                        }
                                    />
                                    {sale.status === 'pending' ? (
                                        <div className="flex flex-wrap gap-2">
                                            <Button
                                                size="sm"
                                                onClick={() => {
                                                    setSuccess('')
                                                    setReview({ sale, status: 'approved' })
                                                }}
                                            >
                                                Aprobar
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={() => {
                                                    setSuccess('')
                                                    setReview({ sale, status: 'rejected' })
                                                }}
                                            >
                                                Rechazar
                                            </Button>
                                        </div>
                                    ) : null}
                                </li>
                            ))}
                        </ul>
                    )}
                    <SellerPagination
                        page={page}
                        totalPages={result.data.totalPages}
                        onPage={setPage}
                    />
                </>
            )}
            {review ? (
                <ReviewDialog
                    {...review}
                    onClose={() => setReview(null)}
                    onSaved={() => {
                        setSuccess(
                            review.status === 'approved'
                                ? 'Venta aprobada y ganancia acreditada.'
                                : 'Venta rechazada e inventario liberado.',
                        )
                        setReview(null)
                    }}
                />
            ) : null}
        </SellerSection>
    )
}

function PayoutDialog({
    sellerId,
    details,
    onClose,
    onSaved,
}: {
    sellerId: string
    details: SellerDetails
    onClose: () => void
    onSaved: () => void
}) {
    const id = useRef<string | null>(null)
    const mutation = useSellerWrite((input: Parameters<typeof sellerApi.payout>[1]) =>
        sellerApi.payout(sellerId, input),
    )

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (mutation.isPending || !details.paymentVersion) return
        const form = new FormData(event.currentTarget)
        id.current ??= crypto.randomUUID()
        mutation.mutate(
            {
                id: id.current,
                amountCents: details.unpaidCents,
                paymentVersion: details.paymentVersion,
                through: details.payoutThrough,
                amountBs: Number(form.get('amountBs')),
                reference: String(form.get('reference')),
            },
            { onSuccess: onSaved },
        )
    }

    return (
        <ActionDialog
            title="Registrar pago al vendedor"
            onClose={onClose}
            busy={mutation.isPending}
        >
            <form className="space-y-4" onSubmit={submit}>
                <p className="font-semibold">Saldo a liquidar {usd(details.unpaidCents)}</p>
                {details.payment ? <PaymentDetails payment={details.payment} /> : null}
                <p className="text-sm text-fg-soft">
                    Realiza el Pago Móvil en tu banco. Registra aquí el importe y la referencia
                    cuando esté confirmado.
                </p>
                <BolivarAmountInput label="Bolívares transferidos" />
                <BankReferenceInput />
                {mutation.error ? (
                    <Alert>
                        {getErrorMessage(mutation.error, 'No pudimos registrar el pago.')}
                    </Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
                        Cerrar
                    </Button>
                    <Button type="submit" isLoading={mutation.isPending}>
                        Registrar pago
                    </Button>
                </div>
            </form>
        </ActionDialog>
    )
}

function ManagedSeller({ seller }: { seller: SellerSummary }) {
    const [tab, setTab] = useState<'sales' | 'offers' | 'payment'>('sales')
    const [payout, setPayout] = useState<SellerDetails | null>(null)
    const [success, setSuccess] = useState(false)
    const result = useSellerData<SellerDetails>(sellerPath(seller.id))
    if (result.isError || !result.data) return <DataState error={result.error} />
    const details = result.data
    return (
        <>
            <h2 className="font-display text-2xl text-fg">{seller.name}</h2>
            <Balances {...details} />
            <div className="flex flex-wrap gap-2" aria-label="Gestión del vendedor">
                <Button
                    variant={tab === 'sales' ? 'primary' : 'secondary'}
                    aria-pressed={tab === 'sales'}
                    onClick={() => setTab('sales')}
                >
                    Revisar ventas
                </Button>
                <Button
                    variant={tab === 'offers' ? 'primary' : 'secondary'}
                    aria-pressed={tab === 'offers'}
                    onClick={() => setTab('offers')}
                >
                    Asignar precios
                </Button>
                <Button
                    variant={tab === 'payment' ? 'primary' : 'secondary'}
                    aria-pressed={tab === 'payment'}
                    onClick={() => setTab('payment')}
                >
                    Liquidar ganancias
                </Button>
            </div>
            {tab === 'sales' ? <Reviews sellerId={seller.id} /> : null}
            {tab === 'offers' ? <Offers seller={seller} /> : null}
            {tab === 'payment' ? (
                <>
                    <SellerSection title="Pago Móvil del vendedor">
                        {details.payment ? (
                            <PaymentDetails payment={details.payment} />
                        ) : (
                            <Alert tone="info">
                                El vendedor todavía debe completar sus datos de Pago Móvil.
                            </Alert>
                        )}
                        {success ? (
                            <SellerSuccessNotice onDismiss={() => setSuccess(false)}>
                                Pago registrado y saldo actualizado.
                            </SellerSuccessNotice>
                        ) : null}
                        <Button
                            disabled={!details.payment || details.unpaidCents <= 0}
                            onClick={() => {
                                setSuccess(false)
                                setPayout(details)
                            }}
                        >
                            Registrar pago del saldo
                        </Button>
                    </SellerSection>
                    <PayoutHistory base={sellerPath(seller.id)} />
                </>
            ) : null}
            {payout ? (
                <PayoutDialog
                    sellerId={seller.id}
                    details={payout}
                    onClose={() => setPayout(null)}
                    onSaved={() => {
                        setPayout(null)
                        setSuccess(true)
                    }}
                />
            ) : null}
        </>
    )
}

export function AdminSellersView() {
    const [page, setPage] = useState(1)
    const [selectedId, setSelectedId] = useState('')
    const result = useSellerData<SellerPage<SellerSummary>>(sellerApi.list(page))
    const selected = result.data?.items.find(({ id }) => id === selectedId)
    return (
        <div className="space-y-6">
            <h1 className="font-display text-3xl text-fg">Vendedores</h1>
            <SellerSection title="Saldos por vendedor">
                {result.isError || !result.data ? (
                    <DataState error={result.error} />
                ) : (
                    <>
                        {result.data.items.length === 0 ? (
                            <p className="text-sm text-fg-soft">
                                Crea una cuenta con el rol Vendedor en Administración → Usuarios.
                            </p>
                        ) : (
                            <ul className="grid gap-2 sm:grid-cols-2">
                                {result.data.items.map((seller) => (
                                    <li key={seller.id}>
                                        <button
                                            type="button"
                                            aria-pressed={seller.id === selectedId}
                                            className="w-full rounded-2xl border border-line p-4 text-left text-fg hover:bg-elevated aria-pressed:border-accent aria-pressed:bg-elevated"
                                            onClick={() => setSelectedId(seller.id)}
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <strong>{seller.name}</strong>
                                                {!seller.isActive || seller.role !== 'SELLER' ? (
                                                    <Badge tone="neutral">
                                                        Cuenta sin acceso a ventas
                                                    </Badge>
                                                ) : null}
                                            </div>
                                            <span className="mt-2 block text-sm text-fg-soft">
                                                Por pagar {usd(seller.unpaidCents)} · En revisión{' '}
                                                {usd(seller.pendingCents)}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <SellerPagination
                            page={page}
                            totalPages={result.data.totalPages}
                            onPage={(next) => {
                                setSelectedId('')
                                setPage(next)
                            }}
                        />
                    </>
                )}
            </SellerSection>
            {selected ? <ManagedSeller key={selected.id} seller={selected} /> : null}
        </div>
    )
}
