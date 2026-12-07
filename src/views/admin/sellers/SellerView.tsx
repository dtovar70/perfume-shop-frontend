import { useRef, useState, type FormEvent } from 'react'

import { IdNumberField } from '@/components/shared/IdNumberField'
import { MobilePhoneField } from '@/components/shared/MobilePhoneField'
import { ProductThumbnail } from '@/components/shared/ProductThumbnail'
import { Alert, Button, Input, Select } from '@/components/ui'
import { DatePicker } from '@/components/ui/DatePicker'
import { TEXT_INPUT_MAX_LENGTH } from '@/constants/ui.constant'
import { getErrorMessage } from '@/services/errors'
import { formatBolivares, usdToBolivares } from '@/utils/formatBolivares'
import { todayInCaracas } from '@/utils/formatDate'
import { useBanks } from '@/utils/hooks/useBanks'
import { idNumberSchema, mobilePhoneSchema } from '@/utils/veFormats'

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
    useSellerData,
    useSellerWrite,
    type ReportInput,
    type SalePaymentInput,
    type SellerHome,
    type SellerPage,
    type SellerPayment,
    type SellerProduct,
    type SellerSale,
} from './seller-api'

function useSalePaymentForm(initial?: SalePaymentInput) {
    const [paidOn, setPaidOn] = useState(initial?.paidOn ?? todayInCaracas)
    const [bankCode, setBankCode] = useState(initial?.bankCode ?? '')

    function read(form: HTMLFormElement): SalePaymentInput {
        const data = new FormData(form)
        return {
            paidOn,
            bankCode,
            reference: String(data.get('reference')),
            amountBs: Number(data.get('amountBs')),
        }
    }

    return { paidOn, setPaidOn, bankCode, setBankCode, read }
}

function SalePaymentFields({
    payment,
    initial,
}: {
    payment: ReturnType<typeof useSalePaymentForm>
    initial?: SalePaymentInput
}) {
    const { options, error } = useBanks()
    const initialBank = initial?.bankCode
    const bankOptions =
        initialBank && !options.some(({ value }) => value === initialBank)
            ? [...options, { value: initialBank, label: `${initialBank} · Banco registrado` }]
            : options

    return (
        <>
            <DatePicker
                label="Fecha del pago"
                value={payment.paidOn}
                onChange={payment.setPaidOn}
                max={todayInCaracas()}
            />
            <Select
                label="Banco del cliente"
                placeholder="Elige el banco"
                options={bankOptions}
                value={payment.bankCode}
                onChange={(event) => payment.setBankCode(event.target.value)}
            />
            <BankReferenceInput initialReference={initial?.reference} />
            <BolivarAmountInput
                label="Monto recibido en bolívares"
                initialAmount={initial?.amountBs}
            />
            {error ? (
                <div className="sm:col-span-2">
                    <DataState error={error} />
                </div>
            ) : null}
        </>
    )
}

function ReportSale({
    item,
    home,
    onClose,
    onSaved,
}: {
    item: SellerProduct
    home: SellerHome
    onClose: () => void
    onSaved: () => void
}) {
    const [quantity, setQuantity] = useState(1)
    const payment = useSalePaymentForm()
    const attempt = useRef<{ scope: string; id: string } | null>(null)
    const mutation = useSellerWrite(sellerApi.report)
    const retailTotal = item.retailCents * (quantity || 0)
    const expectedBs =
        home.rate === null ? null : formatBolivares(usdToBolivares(retailTotal / 100, home.rate))

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (mutation.isPending || !payment.bankCode || !payment.paidOn || !home.storePayment) return
        const values: Omit<ReportInput, 'id'> = {
            productId: item.productId,
            variantId: item.variantId,
            costCents: item.costCents,
            retailCents: item.retailCents,
            quantity,
            ...payment.read(event.currentTarget),
        }
        const scope = JSON.stringify(values)
        if (attempt.current?.scope !== scope) attempt.current = { scope, id: crypto.randomUUID() }
        mutation.mutate({ ...values, id: attempt.current.id }, { onSuccess: onSaved })
    }

    return (
        <ActionDialog
            title={`Reportar venta de ${item.name}`}
            onClose={onClose}
            busy={mutation.isPending}
        >
            <form className="space-y-4" onSubmit={submit}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                        label="Unidades"
                        type="number"
                        min={1}
                        max={Math.min(item.stock, 1000)}
                        value={quantity || ''}
                        onChange={(event) => setQuantity(Number(event.target.value))}
                        required
                    />
                    <SalePaymentFields payment={payment} />
                </div>
                <p className="text-sm text-fg">
                    Total {usd(retailTotal)} · Ganancia{' '}
                    {usd((item.retailCents - item.costCents) * quantity)}
                </p>
                {home.storePayment ? (
                    <PaymentDetails payment={home.storePayment} amount={expectedBs ?? undefined} />
                ) : (
                    <Alert>La tienda debe configurar su Pago Móvil.</Alert>
                )}
                {mutation.error ? (
                    <Alert>
                        {getErrorMessage(mutation.error, 'No pudimos reportar la venta.')}
                    </Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
                        Cerrar
                    </Button>
                    <Button
                        type="submit"
                        isLoading={mutation.isPending}
                        disabled={
                            mutation.isPending ||
                            !payment.bankCode ||
                            !payment.paidOn ||
                            !home.storePayment
                        }
                    >
                        Reportar y reservar
                    </Button>
                </div>
            </form>
        </ActionDialog>
    )
}

function EditSalePayment({
    sale,
    onClose,
    onSaved,
}: {
    sale: SellerSale
    onClose: () => void
    onSaved: () => void
}) {
    const payment = useSalePaymentForm(sale)
    const mutation = useSellerWrite((input: SalePaymentInput) =>
        sellerApi.editSalePayment(sale.id, { ...input, paymentVersion: sale.paymentVersion }),
    )

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (mutation.isPending || !payment.bankCode || !payment.paidOn) return
        mutation.mutate(payment.read(event.currentTarget), { onSuccess: onSaved })
    }

    return (
        <ActionDialog
            title={`Editar pago de ${sale.productName}`}
            onClose={onClose}
            busy={mutation.isPending}
        >
            <form className="space-y-4" onSubmit={submit}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <SalePaymentFields payment={payment} initial={sale} />
                </div>
                {sale.expectedBs !== null ? (
                    <p className="text-sm text-fg">
                        Equivalente al reportar {formatBolivares(sale.expectedBs)}
                    </p>
                ) : null}
                {mutation.error ? (
                    <Alert>
                        {getErrorMessage(mutation.error, 'No pudimos guardar los cambios.')}
                    </Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2">
                    <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
                        Cerrar
                    </Button>
                    <Button
                        type="submit"
                        isLoading={mutation.isPending}
                        disabled={mutation.isPending || !payment.bankCode || !payment.paidOn}
                    >
                        Guardar cambios
                    </Button>
                </div>
            </form>
        </ActionDialog>
    )
}

const sellerPhoneSchema = mobilePhoneSchema({ required: 'Escribe el teléfono de Pago Móvil' })
const sellerIdSchema = idNumberSchema({ required: 'Escribe la cédula o RIF' })

function PaymentForm({ payment }: { payment: SellerPayment | null }) {
    const [bankCode, setBankCode] = useState(payment?.bankCode ?? '')
    const [phone, setPhone] = useState(payment?.phone ?? '')
    const [idNumber, setIdNumber] = useState(payment?.idNumber ?? '')
    const [attempted, setAttempted] = useState(false)
    const { options, error } = useBanks()
    const mutation = useSellerWrite(sellerApi.payment)
    const bankOptions =
        payment && payment.bankCode === bankCode && !options.some(({ value }) => value === bankCode)
            ? [...options, { value: bankCode, label: payment.bankName, disabled: true }]
            : options
    const phoneResult = sellerPhoneSchema.safeParse(phone)
    const idResult = sellerIdSchema.safeParse(idNumber)

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setAttempted(true)
        if (mutation.isPending || !bankCode || !phoneResult.success || !idResult.success) return
        const form = new FormData(event.currentTarget)
        mutation.mutate({
            bankCode,
            phone: phoneResult.data,
            idNumber: idResult.data,
            holderName: String(form.get('holderName')).trim(),
        })
    }

    return (
        <SellerSection title="Mi Pago Móvil">
            <form className="space-y-4" onSubmit={submit}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                        label="Banco"
                        placeholder="Elige el banco"
                        options={bankOptions}
                        value={bankCode}
                        onChange={(event) => setBankCode(event.target.value)}
                    />
                    <Input
                        name="holderName"
                        label="Titular"
                        maxLength={TEXT_INPUT_MAX_LENGTH}
                        defaultValue={payment?.holderName}
                        required
                    />
                    <MobilePhoneField
                        label="Teléfono"
                        value={phone}
                        onChange={setPhone}
                        autoComplete="tel-national"
                        error={attempted ? phoneResult.error?.issues[0]?.message : undefined}
                    />
                    <IdNumberField
                        label="Cédula o RIF"
                        value={idNumber}
                        onChange={setIdNumber}
                        error={attempted ? idResult.error?.issues[0]?.message : undefined}
                    />
                </div>
                {error ? <DataState error={error} /> : null}
                {mutation.error ? (
                    <Alert>
                        {getErrorMessage(mutation.error, 'No pudimos guardar los datos.')}
                    </Alert>
                ) : null}
                {mutation.isSuccess ? (
                    <SellerSuccessNotice onDismiss={mutation.reset}>
                        Datos de Pago Móvil guardados.
                    </SellerSuccessNotice>
                ) : null}
                <Button
                    type="submit"
                    isLoading={mutation.isPending}
                    disabled={
                        mutation.isPending || !options.some(({ value }) => value === bankCode)
                    }
                >
                    Guardar Pago Móvil
                </Button>
            </form>
        </SellerSection>
    )
}

function SellerSalesHistory() {
    const [page, setPage] = useState(1)
    const [editing, setEditing] = useState<SellerSale | null>(null)
    const [saved, setSaved] = useState(false)
    const result = useSellerData<SellerPage<SellerSale>>(sellerApi.sales('/seller', page))
    return (
        <SellerSection title="Mis reportes">
            {saved ? (
                <SellerSuccessNotice onDismiss={() => setSaved(false)}>
                    Datos del pago actualizados.
                </SellerSuccessNotice>
            ) : null}
            {result.isError || !result.data ? (
                <DataState error={result.error} />
            ) : (
                <>
                    {result.data.items.length === 0 ? (
                        <p className="text-sm text-fg-soft">Todavía no has reportado ventas.</p>
                    ) : (
                        <ul className="space-y-3">
                            {result.data.items.map((sale) => (
                                <li
                                    key={sale.id}
                                    className="space-y-2 rounded-2xl border border-line p-4"
                                >
                                    <SaleDetails sale={sale} />
                                    {sale.status === 'pending' ? (
                                        <div className="flex justify-end pt-2">
                                            <Button
                                                size="sm"
                                                variant="primary"
                                                onClick={() => {
                                                    setSaved(false)
                                                    setEditing(sale)
                                                }}
                                            >
                                                Editar pago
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
            {editing ? (
                <EditSalePayment
                    key={editing.id}
                    sale={editing}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null)
                        setSaved(true)
                    }}
                />
            ) : null}
        </SellerSection>
    )
}

export function SellerView() {
    const [page, setPage] = useState(1)
    const [report, setReport] = useState<SellerProduct | null>(null)
    const [saved, setSaved] = useState(false)
    const home = useSellerData<SellerHome>('/seller')
    const catalog = useSellerData<SellerPage<SellerProduct>>(sellerApi.catalog(page))
    if (home.isError || !home.data) return <DataState error={home.error} />
    const { data } = home

    return (
        <div className="space-y-6">
            <h1 className="font-display text-3xl text-fg">Mis ventas</h1>
            <Balances {...data} />
            <SellerSection title="Pago Móvil para tus clientes">
                {data.storePayment ? (
                    <PaymentDetails
                        payment={data.storePayment}
                        instructions={data.storePayment.instructions}
                    />
                ) : (
                    <Alert tone="info">
                        El administrador debe configurar el Pago Móvil de la tienda para que puedas
                        reportar ventas.
                    </Alert>
                )}
            </SellerSection>
            <SellerSection title="Perfumes asignados">
                <p className="text-sm text-fg-soft">
                    Confirma la disponibilidad antes de cobrar y reporta la venta en el momento para
                    reservar las unidades.
                </p>
                {saved ? (
                    <SellerSuccessNotice onDismiss={() => setSaved(false)}>
                        Venta reportada. Las unidades quedaron reservadas mientras el administrador
                        verifica el pago.
                    </SellerSuccessNotice>
                ) : null}
                {catalog.isError || !catalog.data ? (
                    <DataState error={catalog.error} />
                ) : (
                    <>
                        {catalog.data.items.length === 0 ? (
                            <p className="text-sm text-fg-soft">
                                No tienes perfumes disponibles para reportar.
                            </p>
                        ) : (
                            <ul className="grid gap-3 sm:grid-cols-2">
                                {catalog.data.items.map((item) => (
                                    <li
                                        key={`${item.productId}:${item.variantId}`}
                                        className="space-y-3 rounded-2xl border border-line p-4"
                                    >
                                        <div className="flex items-center gap-3">
                                            <ProductThumbnail imageUrl={item.imageUrl} />
                                            <div className="min-w-0">
                                                <h3 className="font-semibold wrap-break-word text-fg">
                                                    {item.name}
                                                </h3>
                                                <p
                                                    className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${item.stock > 0 ? 'text-success' : 'text-fg-soft'}`}
                                                >
                                                    <span
                                                        aria-hidden="true"
                                                        className="size-1.5 shrink-0 rounded-full bg-current"
                                                    />
                                                    {item.stock > 0
                                                        ? `${item.stock} ${item.stock === 1 ? 'disponible' : 'disponibles'}`
                                                        : 'Agotado'}
                                                </p>
                                            </div>
                                        </div>
                                        <p className="text-sm text-fg-soft">
                                            Público {usd(item.retailCents)} · Tu precio{' '}
                                            {usd(item.costCents)} · Ganancia{' '}
                                            {usd(item.retailCents - item.costCents)} por unidad
                                        </p>
                                        {data.rate !== null ? (
                                            <p className="text-sm text-fg">
                                                {formatBolivares(
                                                    usdToBolivares(
                                                        item.retailCents / 100,
                                                        data.rate,
                                                    ),
                                                )}{' '}
                                                por unidad
                                            </p>
                                        ) : null}
                                        <Button
                                            size="sm"
                                            disabled={!item.stock || !data.storePayment}
                                            onClick={() => {
                                                setSaved(false)
                                                setReport(item)
                                            }}
                                        >
                                            Reportar venta
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <SellerPagination
                            page={page}
                            totalPages={catalog.data.totalPages}
                            onPage={setPage}
                        />
                    </>
                )}
            </SellerSection>
            <SellerSalesHistory />
            <PaymentForm payment={data.payment} />
            <PayoutHistory base="/seller" />
            {report ? (
                <ReportSale
                    item={report}
                    home={data}
                    onClose={() => setReport(null)}
                    onSaved={() => {
                        setReport(null)
                        setSaved(true)
                    }}
                />
            ) : null}
        </div>
    )
}
