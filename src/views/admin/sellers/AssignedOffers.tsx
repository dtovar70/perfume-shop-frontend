import { useState } from 'react'

import { Alert, Badge, Button } from '@/components/ui'
import { getErrorMessage } from '@/services/errors'

import { DataState, SellerPagination, SellerSuccessNotice } from './SellerShared'
import {
    sellerApi,
    usd,
    useSellerData,
    useSellerWrite,
    type AssignedOffer,
    type SellerPage,
} from './seller-api'

const OFFER_STATUS = {
    hidden: 'Oculto en la tienda',
    'invalid-price': 'Requiere ajustar el precio',
    'missing-variant': 'Presentación no disponible',
} as const

export function AssignedOffers({
    sellerId,
    onEdit,
    onCopy,
}: {
    sellerId: string
    onEdit: (offer: AssignedOffer) => void
    onCopy?: () => void
}) {
    const [page, setPage] = useState(1)
    const result = useSellerData<SellerPage<AssignedOffer>>(
        sellerApi.assignedOffers(sellerId, page),
    )
    const remove = useSellerWrite(({ productId, variantId }: AssignedOffer) =>
        sellerApi.saveOffer(sellerId, { productId, variantId, costCents: null }),
    )

    return (
        <div className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg text-fg">Perfumes asignados</h3>
                {onCopy ? (
                    <Button size="sm" variant="primary" onClick={onCopy}>
                        Copiar a otro vendedor
                    </Button>
                ) : null}
            </div>
            {remove.isError ? (
                <Alert>{getErrorMessage(remove.error, 'No pudimos quitar el acceso.')}</Alert>
            ) : null}
            {remove.isSuccess ? (
                <SellerSuccessNotice onDismiss={remove.reset}>Acceso quitado.</SellerSuccessNotice>
            ) : null}
            {result.isError || !result.data ? (
                <DataState error={result.error} />
            ) : (
                <>
                    {result.data.items.length === 0 ? (
                        <p className="text-sm text-fg-soft">
                            {result.data.total === 0
                                ? 'Este vendedor todavía no tiene perfumes asignados.'
                                : 'No hay asignaciones en esta página.'}
                        </p>
                    ) : (
                        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                            {result.data.items.map((offer) => (
                                <li
                                    key={`${offer.productId}:${offer.variantId}`}
                                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="font-semibold text-fg">
                                                {offer.productName}
                                                {offer.variantLabel
                                                    ? ` · ${offer.variantLabel}`
                                                    : ''}
                                            </p>
                                            {offer.status !== 'available' ? (
                                                <Badge tone="neutral">
                                                    {OFFER_STATUS[offer.status]}
                                                </Badge>
                                            ) : null}
                                        </div>
                                        <p className="text-sm text-fg-soft">
                                            Precio del vendedor{' '}
                                            <strong className="text-fg">
                                                {usd(offer.costCents)}
                                            </strong>
                                            {offer.retailCents !== null
                                                ? ` · Público ${usd(offer.retailCents)}`
                                                : ''}
                                        </p>
                                    </div>
                                    {offer.status === 'missing-variant' ? (
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            isLoading={
                                                remove.isPending && remove.variables === offer
                                            }
                                            disabled={remove.isPending}
                                            onClick={() => remove.mutate(offer)}
                                        >
                                            Quitar acceso
                                        </Button>
                                    ) : (
                                        <Button
                                            size="sm"
                                            variant="primary"
                                            onClick={() => onEdit(offer)}
                                        >
                                            Editar precios
                                        </Button>
                                    )}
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
        </div>
    )
}
