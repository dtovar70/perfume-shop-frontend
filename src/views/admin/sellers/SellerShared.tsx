import { useId, useState, type ReactNode } from 'react'

import { CopyButton } from '@/components/shared/CopyButton'
import { Alert, Badge, Button, Dialog, Input, Spinner } from '@/components/ui'
import { NOTICE_DISMISS_MS } from '@/constants/ui.constant'
import { getErrorMessage } from '@/services/errors'
import { insertDigits, rejectNonDigits } from '@/utils/digitInput'
import { formatBolivares, formatVeNumber } from '@/utils/formatBolivares'
import { formatDateTime, formatDay } from '@/utils/formatDate'

import {
    sellerApi,
    usd,
    useSellerData,
    type SellerBalances,
    type SellerPage,
    type SellerPayment,
    type SellerPayout,
    type SellerSale,
} from './seller-api'

export function SellerSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-4 rounded-card border border-line bg-surface p-4 sm:p-6">
            <h2 className="font-display text-xl text-fg">{title}</h2>
            {children}
        </section>
    )
}

export function DataState({ error }: { error?: unknown }) {
    return error ? (
        <Alert>{getErrorMessage(error, 'No pudimos cargar los datos.')}</Alert>
    ) : (
        <div className="flex min-h-16 items-center justify-center text-accent">
            <Spinner />
        </div>
    )
}

export function SellerSuccessNotice({
    children,
    onDismiss,
}: {
    children: ReactNode
    onDismiss: () => void
}) {
    return (
        <Alert tone="success" autoDismissMs={NOTICE_DISMISS_MS} onDismiss={onDismiss}>
            {children}
        </Alert>
    )
}

const REFERENCE_MIN_DIGITS = 6
const REFERENCE_MAX_DIGITS = 30

export function BankReferenceInput({ initialReference = '' }: { initialReference?: string }) {
    const [reference, setReference] = useState(initialReference)

    return (
        <Input
            name="reference"
            label="Referencia bancaria"
            hint={`Entre ${REFERENCE_MIN_DIGITS} y ${REFERENCE_MAX_DIGITS} dígitos.`}
            inputMode="numeric"
            pattern={`[0-9]{${REFERENCE_MIN_DIGITS},${REFERENCE_MAX_DIGITS}}`}
            minLength={REFERENCE_MIN_DIGITS}
            maxLength={REFERENCE_MAX_DIGITS}
            value={reference}
            onBeforeInput={rejectNonDigits}
            onChange={(event) =>
                setReference(event.target.value.replace(/\D/g, '').slice(0, REFERENCE_MAX_DIGITS))
            }
            onPaste={(event) => {
                event.preventDefault()
                setReference(
                    insertDigits(
                        event.currentTarget,
                        event.clipboardData.getData('text'),
                        REFERENCE_MAX_DIGITS,
                    ),
                )
            }}
            required
        />
    )
}

// The API accepts up to 12 integer digits and two decimal places for amounts in bolívares.
const AMOUNT_INTEGER_DIGITS = 12
const AMOUNT_DECIMAL_DIGITS = 2

function formatAmountDraft(text: string): string {
    const [integer = '', decimals] = text.replace(/[^\d,]/g, '').split(',')
    const whole = integer.slice(0, AMOUNT_INTEGER_DIGITS).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    return decimals === undefined
        ? whole
        : `${whole || '0'},${decimals.slice(0, AMOUNT_DECIMAL_DIGITS)}`
}

export function BolivarAmountInput({
    label,
    initialAmount,
}: {
    label: string
    initialAmount?: number
}) {
    const [amount, setAmount] = useState(() =>
        initialAmount === undefined ? '' : formatVeNumber(initialAmount),
    )
    const numeric = amount.replace(/\./g, '').replace(',', '.')

    function update(input: HTMLInputElement, raw: string, position: number) {
        const formatted = formatAmountDraft(raw)
        const digitsBeforeCaret = raw.slice(0, position).replace(/[^\d,]/g, '').length
        let caret = 0
        let digits = 0
        while (caret < formatted.length && digits < digitsBeforeCaret) {
            if (formatted[caret] !== '.') digits++
            caret++
        }
        setAmount(formatted)
        input.value = formatted
        input.setSelectionRange(caret, caret)
    }

    return (
        <>
            <Input
                label={label}
                placeholder="0,00"
                hint="Usa coma para los decimales. Ejemplo: 150.000,00."
                leadingIcon="Bs"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                pattern="(?=.*[1-9])[0-9.]+(,[0-9]{0,2})?"
                onChange={(event) => {
                    const input = event.currentTarget
                    update(input, input.value, input.selectionStart ?? input.value.length)
                }}
                onPaste={(event) => {
                    const input = event.currentTarget
                    const start = input.selectionStart ?? input.value.length
                    const end = input.selectionEnd ?? start
                    const text = event.clipboardData
                        .getData('text')
                        .trim()
                        .replace(/^Bs\.?\s*/i, '')
                    const inserted = /^\d+\.\d{1,2}$/.test(text) ? text.replace('.', ',') : text
                    event.preventDefault()
                    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(inserted)) return
                    const next = `${input.value.slice(0, start)}${inserted}${input.value.slice(end)}`
                    const ungrouped = next.replace(/\./g, '')
                    if (!/^\d{1,12}(?:,\d{0,2})?$/.test(ungrouped)) return
                    update(input, next, start + inserted.length)
                }}
                onBlur={() => {
                    if (Number(numeric) > 0) setAmount(formatVeNumber(Number(numeric)))
                }}
                required
            />
            <input type="hidden" name="amountBs" value={numeric} />
        </>
    )
}

export function Balances({ pendingCents, unpaidCents, paidCents }: SellerBalances) {
    const balances = [
        { name: 'En revisión', value: pendingCents },
        { name: 'Pendiente de pago', value: unpaidCents },
        { name: 'Pagado', value: paidCents },
    ]
    return (
        <dl className="grid gap-3 sm:grid-cols-3">
            {balances.map(({ name, value }) => (
                <div key={name} className="rounded-card border border-line bg-elevated p-4">
                    <dt className="text-sm text-fg-soft">{name}</dt>
                    <dd className="mt-1 font-display text-2xl text-fg tabular-nums">
                        {usd(value)}
                    </dd>
                </div>
            ))}
        </dl>
    )
}

export function PaymentDetails({
    payment,
    instructions,
    amount,
}: {
    payment: SellerPayment
    instructions?: string
    amount?: string
}) {
    const bank = `${payment.bankCode} · ${payment.bankName}`
    const copy = [payment.holderName, bank, payment.phone, payment.idNumber, amount, instructions]
        .filter(Boolean)
        .join('\n')
    return (
        <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 text-sm text-fg sm:grid-cols-4">
                <div>
                    <dt className="text-fg-soft">Titular</dt>
                    <dd className="wrap-break-word">{payment.holderName}</dd>
                </div>
                <div>
                    <dt className="text-fg-soft">Banco</dt>
                    <dd>{bank}</dd>
                </div>
                <div>
                    <dt className="text-fg-soft">Teléfono</dt>
                    <dd>{payment.phone}</dd>
                </div>
                <div>
                    <dt className="text-fg-soft">Cédula o RIF</dt>
                    <dd>{payment.idNumber}</dd>
                </div>
            </dl>
            {amount ? <p className="text-sm text-fg">Monto de referencia {amount}</p> : null}
            {instructions ? <p className="text-sm text-fg-soft">{instructions}</p> : null}
            <CopyButton value={copy} label="Copiar datos de Pago Móvil">
                Copiar datos
            </CopyButton>
        </div>
    )
}

export function SellerPagination({
    page,
    totalPages,
    onPage,
}: {
    page: number
    totalPages: number
    onPage: (page: number) => void
}) {
    if (totalPages < 2 && page === 1) return null
    return (
        <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
                size="sm"
                variant="secondary"
                disabled={page === 1}
                onClick={() => onPage(page - 1)}
            >
                Anterior
            </Button>
            <span className="text-sm text-fg-soft">
                Página {page} de {totalPages}
            </span>
            <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => onPage(page + 1)}
            >
                Siguiente
            </Button>
        </div>
    )
}

export function SaleDetails({ sale, bankName }: { sale: SellerSale; bankName?: string }) {
    const label = sale.payoutId
        ? 'Pagada'
        : { pending: 'En revisión', approved: 'Aprobada', rejected: 'Rechazada' }[sale.status]
    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-fg">
                    {sale.productName} × {sale.quantity}
                </h3>
                <Badge
                    tone={
                        sale.status === 'rejected'
                            ? 'blush'
                            : sale.status === 'pending'
                              ? 'butter'
                              : 'mint'
                    }
                >
                    {label}
                </Badge>
            </div>
            <dl className="grid gap-2 text-sm text-fg-soft sm:grid-cols-2">
                <div>
                    <dt className="inline">Venta </dt>
                    <dd className="inline text-fg">{usd(sale.retailCents * sale.quantity)}</dd>
                </div>
                <div>
                    <dt className="inline">Ganancia </dt>
                    <dd className="inline text-fg">{usd(sale.gainCents)}</dd>
                </div>
                <div>
                    <dt className="inline">Pago del cliente </dt>
                    <dd className="inline text-fg">
                        {formatBolivares(sale.amountBs)} · {formatDay(sale.paidOn)}
                    </dd>
                </div>
                <div>
                    <dt className="inline">Referencia </dt>
                    <dd className="inline text-fg">
                        {sale.reference} · {bankName ?? sale.bankCode}
                    </dd>
                </div>
                {sale.expectedBs !== null ? (
                    <div>
                        <dt className="inline">Equivalente al reportar </dt>
                        <dd className="inline text-fg">{formatBolivares(sale.expectedBs)}</dd>
                    </div>
                ) : null}
            </dl>
            {sale.rejectionReason ? (
                <p className="text-sm wrap-break-word text-fg">
                    Motivo del rechazo · {sale.rejectionReason}
                </p>
            ) : null}
        </>
    )
}

export function PayoutHistory({ base }: { base: string }) {
    const [page, setPage] = useState(1)
    const result = useSellerData<SellerPage<SellerPayout>>(sellerApi.payouts(base, page))
    return (
        <SellerSection title="Historial de pagos">
            {result.isError || !result.data ? (
                <DataState error={result.error} />
            ) : (
                <>
                    {result.data.items.length === 0 ? (
                        <p className="text-sm text-fg-soft">Todavía no hay pagos registrados.</p>
                    ) : (
                        <ul className="divide-y divide-line">
                            {result.data.items.map((payout) => (
                                <li
                                    key={payout.id}
                                    className="flex flex-wrap justify-between gap-2 py-3 text-sm text-fg"
                                >
                                    <strong>
                                        {usd(payout.amountCents)} ·{' '}
                                        {formatBolivares(payout.amountBs)}
                                    </strong>
                                    <span>
                                        {formatDateTime(payout.paidAt)} · Ref. {payout.reference}
                                    </span>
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
        </SellerSection>
    )
}

export function ActionDialog({
    title,
    onClose,
    busy,
    children,
}: {
    title: string
    onClose: () => void
    busy: boolean
    children: ReactNode
}) {
    const titleId = useId()
    return (
        <Dialog
            isOpen
            onClose={() => {
                if (!busy) onClose()
            }}
            labelledBy={titleId}
            className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl rounded-card border border-line bg-surface text-fg"
        >
            <div className="scroll-soft max-h-[calc(90dvh-2px)] overflow-y-auto overscroll-contain p-5 sm:p-6">
                <h2 id={titleId} className="mb-4 font-display text-xl">
                    {title}
                </h2>
                {children}
            </div>
        </Dialog>
    )
}
