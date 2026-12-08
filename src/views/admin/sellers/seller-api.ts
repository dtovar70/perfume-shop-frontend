import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { UserRole } from '@/@types/admin'
import type { Paginated } from '@/@types/common'
import type { PaymentContent } from '@/@types/content'
import { apiClient } from '@/services/ApiClient'
import { formatCurrency } from '@/utils/formatCurrency'

export type SaleStatus = 'pending' | 'approved' | 'rejected'

export interface SellerPayment {
    bankCode: string
    bankName: string
    phone: string
    idNumber: string
    holderName: string
}

export interface SellerBalances {
    pendingCents: number
    unpaidCents: number
    paidCents: number
}

export interface SellerDetails extends SellerBalances {
    payment: SellerPayment | null
    paymentVersion: string | null
    payoutThrough: string
}

export interface SellerHome extends SellerBalances {
    storePayment: PaymentContent | null
    payment: SellerPayment | null
    rate: number | null
}

export interface SellerSummary extends SellerBalances {
    id: string
    name: string
    isActive: boolean
    role: UserRole
}

export interface Offer {
    productId: string
    variantId: string
    costCents: number
}

export interface AssignedOffer extends Offer {
    productName: string
    variantLabel: string | null
    retailCents: number | null
    status: 'available' | 'hidden' | 'invalid-price' | 'missing-variant'
}

export interface OfferCopySummary {
    added: number
    updated: number
    kept: number
    unavailable: number
}

export interface OfferCopyPreview extends OfferCopySummary {
    version: string
    entries: (Offer & {
        productName: string
        variantLabel: string | null
        retailCents: number
        previousCostCents: number | null
    })[]
}

interface OfferCopyOptions {
    sourceSellerId: string
    replaceExisting: boolean
}

export interface SellerProduct extends Offer {
    name: string
    imageUrl: string | null
    retailCents: number
    stock: number
}

export interface SellerSale extends Offer {
    id: string
    productName: string
    quantity: number
    retailCents: number
    gainCents: number
    reference: string
    bankCode: string
    paidOn: string
    amountBs: number
    expectedBs: number | null
    paymentVersion: string
    status: SaleStatus
    reportedAt: string
    rejectionReason: string | null
    payoutId: string | null
}

export interface SellerPayout {
    id: string
    amountCents: number
    amountBs: number
    reference: string
    paidAt: string
}

export interface SalePaymentInput {
    reference: string
    bankCode: string
    paidOn: string
    amountBs: number
}

export interface ReportInput extends Offer, SalePaymentInput {
    id: string
    quantity: number
    retailCents: number
}

const SELLERS = ['admin', 'sellers'] as const
const ROOT = '/admin/sellers'
export const sellerPath = (id: string) => `${ROOT}/${encodeURIComponent(id)}`

export function useSellerData<T>(path: string, enabled = true) {
    return useQuery({
        queryKey: [...SELLERS, path],
        queryFn: ({ signal }) => apiClient.get<T>(path, { signal }),
        enabled,
        staleTime: 0,
        refetchInterval: 30_000,
    })
}

export function useSellerWrite<T, Result>(write: (input: T) => Promise<Result>) {
    const client = useQueryClient()
    return useMutation({
        mutationFn: write,
        onSettled: () => client.invalidateQueries({ queryKey: SELLERS }),
    })
}

export const sellerApi = {
    list: (page: number) => `${ROOT}?page=${page}`,
    assignedOffers: (id: string, page: number) => `${sellerPath(id)}/offers?page=${page}`,
    offerPrices: (id: string, productIds: string[]) =>
        `${sellerPath(id)}/offer-prices?${new URLSearchParams({ productIds: productIds.join(',') })}`,
    previewOfferCopy: (id: string, options: OfferCopyOptions) =>
        `${sellerPath(id)}/offer-copy?${new URLSearchParams({ sourceSellerId: options.sourceSellerId, replaceExisting: String(options.replaceExisting) })}`,
    copyOffers: (id: string, input: OfferCopyOptions & { version: string; prices?: Offer[] }) =>
        apiClient.post<OfferCopySummary>(`${sellerPath(id)}/offer-copy`, input),
    catalog: (page: number) => `/seller/catalog?page=${page}`,
    sales: (base: string, page: number, status?: SaleStatus) =>
        `${base}/sales?page=${page}${status ? `&status=${status}` : ''}`,
    payouts: (base: string, page: number) => `${base}/payouts?page=${page}`,
    report: (input: ReportInput) => apiClient.post('/seller/sales', input),
    editSalePayment: (id: string, input: SalePaymentInput & { paymentVersion: string }) =>
        apiClient.patch(`/seller/sales/${encodeURIComponent(id)}`, input),
    payment: (input: Omit<SellerPayment, 'bankName'>) => apiClient.put('/seller/payment', input),
    saveOffer: (id: string, input: Omit<Offer, 'costCents'> & { costCents: number | null }) =>
        apiClient.put(`${sellerPath(id)}/offers`, input),
    review: (
        id: string,
        input: { paymentVersion: string; status: 'approved' | 'rejected'; reason?: string },
    ) => apiClient.patch(`${ROOT}/sales/${encodeURIComponent(id)}`, input),
    payout: (
        id: string,
        input: {
            id: string
            amountCents: number
            amountBs: number
            reference: string
            paymentVersion: string
            through: string
        },
    ) => apiClient.post(`${sellerPath(id)}/payouts`, input),
}

export type SellerPage<T> = Paginated<T>

export const usd = (cents: number) => formatCurrency(cents / 100)
