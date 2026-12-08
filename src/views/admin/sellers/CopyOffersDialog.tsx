import { useId, useState } from 'react'

import { CheckboxField } from '@/components/shared/CheckboxField'
import { Alert, Button, Input } from '@/components/ui'
import { getErrorMessage } from '@/services/errors'

import { ActionDialog, DataState, SellerPagination } from './SellerShared'
import {
    sellerApi,
    usd,
    useSellerData,
    useSellerWrite,
    type Offer,
    type OfferCopyPreview,
    type OfferCopySummary,
    type SellerPage,
    type SellerSummary,
} from './seller-api'

export function CopyOffersDialog({
    source,
    onClose,
    onSaved,
}: {
    source: SellerSummary
    onClose: () => void
    onSaved: (result: OfferCopySummary, destinationName: string) => void
}) {
    const radioName = useId()
    const [page, setPage] = useState(1)
    const [destination, setDestination] = useState<Pick<SellerSummary, 'id' | 'name'> | null>(null)
    const [replaceExisting, setReplaceExisting] = useState(false)
    const [draftPrices, setDraftPrices] = useState<Record<string, string>>({})
    const options = { sourceSellerId: source.id, replaceExisting }
    const sellers = useSellerData<SellerPage<SellerSummary>>(sellerApi.list(page))
    const destinations = sellers.data?.items.filter(
        ({ id, role, isActive }) => id !== source.id && role === 'SELLER' && isActive,
    )
    const preview = useSellerData<OfferCopyPreview>(
        sellerApi.previewOfferCopy(destination?.id ?? '', options),
        Boolean(destination),
    )
    const copy = useSellerWrite(
        ({
            destinationId,
            ...input
        }: {
            destinationId: string
            version: string
            prices: Offer[]
        }) => sellerApi.copyOffers(destinationId, { ...options, ...input }),
    )
    const plan = preview.data
    const rows = (plan?.entries ?? []).map((entry) => {
        const { productId, variantId, productName, variantLabel, costCents, retailCents } = entry
        const key = JSON.stringify([productId, variantId])
        const value = draftPrices[key] ?? (costCents / 100).toFixed(2)
        const parsed = Math.round(Number(value) * 100)
        const price =
            /^\d*(?:\.\d{1,2})?$/.test(value) && value !== '' && parsed < retailCents
                ? parsed
                : null
        return {
            entry,
            key,
            value,
            price,
            name: variantLabel ? `${productName} · ${variantLabel}` : productName,
        }
    })
    const updated = rows.filter(
        ({ entry, price }) =>
            entry.previousCostCents !== null && price !== null && price !== entry.previousCostCents,
    ).length
    const hasChanges = (plan?.added ?? 0) + updated > 0
    const canCopy = Boolean(
        destination &&
        plan &&
        hasChanges &&
        rows.every(({ price }) => price !== null) &&
        !preview.isError &&
        !preview.isFetching &&
        !copy.isPending,
    )

    function chooseDestination(seller: Pick<SellerSummary, 'id' | 'name'> | null) {
        setDestination(seller)
        setReplaceExisting(false)
        setDraftPrices({})
        copy.reset()
    }

    function submit() {
        if (!canCopy || !destination || !plan) return
        const prices = rows.flatMap(({ entry, price }) =>
            price === null || price === entry.costCents
                ? []
                : [
                      {
                          productId: entry.productId,
                          variantId: entry.variantId,
                          costCents: price,
                      },
                  ],
        )
        copy.mutate(
            { destinationId: destination.id, version: plan.version, prices },
            {
                onSuccess: (result) => onSaved(result, destination.name),
            },
        )
    }

    return (
        <ActionDialog
            title="Copiar perfumes a otro vendedor"
            onClose={onClose}
            busy={copy.isPending}
        >
            <div className="space-y-4">
                <div className="rounded-xl border border-line bg-elevated px-3 py-2.5 text-sm">
                    <p className="text-fg-soft">Origen</p>
                    <p className="font-semibold wrap-break-word text-fg">{source.name}</p>
                </div>
                <fieldset className="space-y-2" disabled={copy.isPending}>
                    <legend className="text-sm font-semibold text-fg">Destino</legend>
                    {sellers.isError || !sellers.data ? (
                        <DataState error={sellers.error} />
                    ) : (
                        <>
                            {destinations?.length ? (
                                <div className="scroll-soft max-h-44 space-y-1.5 overflow-y-auto">
                                    {destinations.map((seller) => (
                                        <label
                                            key={seller.id}
                                            className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm text-fg hover:bg-elevated has-checked:border-accent has-checked:bg-cherry-tint"
                                        >
                                            <input
                                                type="radio"
                                                name={radioName}
                                                value={seller.id}
                                                className="size-4 shrink-0 accent-cherry-500"
                                                checked={destination?.id === seller.id}
                                                onChange={() => chooseDestination(seller)}
                                            />
                                            <span className="wrap-break-word">{seller.name}</span>
                                        </label>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-fg-soft">
                                    {sellers.data.totalPages > 1
                                        ? 'No hay otro vendedor activo en esta página.'
                                        : 'Necesitas otro vendedor activo que reciba las asignaciones.'}
                                </p>
                            )}
                            <SellerPagination
                                page={page}
                                totalPages={sellers.data.totalPages}
                                onPage={(next) => {
                                    setPage(next)
                                    chooseDestination(null)
                                }}
                            />
                        </>
                    )}
                </fieldset>
                {!destination && destinations?.length ? (
                    <p className="text-sm text-fg-soft">
                        Elige quién recibirá los perfumes para ver qué se puede copiar.
                    </p>
                ) : null}
                {destination ? (
                    <>
                        {replaceExisting || (plan && plan.kept > 0) ? (
                            <CheckboxField
                                checked={replaceExisting}
                                onChange={(checked) => {
                                    setReplaceExisting(checked)
                                    copy.reset()
                                }}
                                hint={`Permite cambiar el precio de las presentaciones que ya tenga ${destination.name}.`}
                                disabled={copy.isPending}
                            >
                                Reemplazar precios existentes
                            </CheckboxField>
                        ) : null}
                        {preview.isError || !plan ? (
                            <DataState error={preview.error} />
                        ) : (
                            <div className="space-y-2">
                                <h3 className="text-sm font-semibold text-fg">
                                    Precios para {destination.name}
                                </h3>
                                <p className="text-sm text-fg-soft">
                                    {plan.added} nuevas · {updated} por actualizar ·{' '}
                                    {plan.kept + plan.updated - updated} sin cambios
                                </p>
                                {plan.unavailable > 0 ? (
                                    <p className="text-sm text-fg-soft">
                                        {plan.unavailable} asignaciones se omiten por producto
                                        oculto, presentación retirada o precio inválido.
                                    </p>
                                ) : null}
                                {rows.length ? (
                                    <ul className="scroll-soft max-h-52 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
                                        {rows.map(({ entry, key, value, price, name }) => (
                                            <li
                                                key={key}
                                                className="grid items-center gap-2 px-3 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_9rem]"
                                            >
                                                <div className="min-w-0">
                                                    <p className="font-semibold wrap-break-word text-fg">
                                                        {name}
                                                    </p>
                                                    <p className="text-xs text-fg-soft">
                                                        Origen {usd(entry.costCents)}
                                                        {entry.previousCostCents !== null
                                                            ? ` · Destino actual ${usd(entry.previousCostCents)}`
                                                            : ''}
                                                    </p>
                                                </div>
                                                <Input
                                                    label={`Precio para ${destination.name} de ${name} (USD)`}
                                                    hideLabel
                                                    type="number"
                                                    min={0}
                                                    max={(entry.retailCents - 1) / 100}
                                                    step="0.01"
                                                    leadingIcon="$"
                                                    value={value}
                                                    disabled={copy.isPending}
                                                    error={
                                                        price === null
                                                            ? `Escribe un precio desde $0 y menor que ${usd(entry.retailCents)}, con hasta dos decimales.`
                                                            : undefined
                                                    }
                                                    onChange={(event) => {
                                                        const next = event.target.value
                                                        setDraftPrices((current) => ({
                                                            ...current,
                                                            [key]: next,
                                                        }))
                                                    }}
                                                />
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-fg">
                                        {plan.kept > 0
                                            ? 'El destino ya tiene estas asignaciones. Marca «Reemplazar precios existentes» para ajustar sus precios.'
                                            : 'El vendedor de origen no tiene asignaciones vigentes para copiar.'}
                                    </p>
                                )}
                                {rows.length > 0 && !hasChanges ? (
                                    <p className="text-sm text-fg-soft">
                                        Cambia un precio para habilitar la copia.
                                    </p>
                                ) : null}
                            </div>
                        )}
                    </>
                ) : null}
                {copy.error ? (
                    <Alert>
                        {getErrorMessage(copy.error, 'No pudimos copiar las asignaciones.')}
                    </Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={copy.isPending}>
                        Cancelar
                    </Button>
                    <Button disabled={!canCopy} isLoading={copy.isPending} onClick={submit}>
                        Copiar asignaciones
                    </Button>
                </div>
            </div>
        </ActionDialog>
    )
}
