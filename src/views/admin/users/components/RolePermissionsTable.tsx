import { Check, ChevronDown, ShieldCheck, X } from 'lucide-react'

import type { UserRole } from '@/@types/admin'
import { cn } from '@/utils/cn'
import { ROLE_CAPABILITIES, roleCan } from '@/views/admin/constants/rolePermissions'
import { ROLE_LABEL, USER_ROLES } from '@/views/admin/users/schema/user.schema'

/** Phones get a short column header; the full name stays for screen readers. */
const SHORT_ROLE_LABEL: Record<UserRole, string> = {
    ADMIN: 'Admin',
    EDITOR: 'Editor',
    SELLER: 'Vend.',
}

function Allowed({ allowed }: { allowed: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex size-7 items-center justify-center rounded-full',
                allowed ? 'bg-success/10 text-fg' : 'bg-line text-fg-soft',
            )}
        >
            {allowed ? (
                <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />
            ) : (
                <X aria-hidden="true" className="size-4" />
            )}
            <span className="sr-only">{allowed ? 'Sí' : 'No'}</span>
        </span>
    )
}

/**
 * "¿Qué puede hacer cada rol?": a collapsible comparison of both roles, from the same list the
 * API enforces (see `rolePermissions.ts`). The abbreviated labels keep the table readable on phones.
 */
export function RolePermissionsTable({ className }: { className?: string }) {
    return (
        <details
            className={cn(
                'group overflow-hidden rounded-card border border-line bg-surface shadow-soft',
                className,
            )}
        >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-card px-5 py-4 font-display text-base text-fg transition hover:bg-elevated/60 focus-visible:ring-2 focus-visible:ring-cherry-500 focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-3">
                    <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-accent" />
                    ¿Qué puede hacer cada rol?
                </span>
                <ChevronDown
                    aria-hidden="true"
                    className="size-5 shrink-0 text-accent transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                />
            </summary>
            <div className="border-t border-line">
                <table className="w-full table-fixed text-sm">
                    <caption className="sr-only">Permisos de cada rol en el panel</caption>
                    <colgroup>
                        <col />
                        {USER_ROLES.map((role) => (
                            <col key={role} className="w-14 sm:w-28" />
                        ))}
                    </colgroup>
                    <thead className="bg-elevated/60">
                        <tr>
                            <th
                                scope="col"
                                className="px-4 py-3 text-left text-xs font-bold tracking-wide text-fg-soft uppercase sm:px-5"
                            >
                                Módulo / acción
                            </th>
                            {USER_ROLES.map((role) => (
                                <th
                                    key={role}
                                    scope="col"
                                    className="px-1 py-3 text-center text-xs font-bold tracking-wide text-fg-soft uppercase"
                                >
                                    <span aria-hidden="true" className="sm:hidden">
                                        {SHORT_ROLE_LABEL[role]}
                                    </span>
                                    <span className="max-sm:sr-only">{ROLE_LABEL[role]}</span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    {ROLE_CAPABILITIES.map(({ area, capabilities }) => (
                        <tbody key={area} className="border-t border-line">
                            <tr>
                                <th
                                    scope="colgroup"
                                    colSpan={USER_ROLES.length + 1}
                                    className="bg-canvas px-4 pt-3 pb-1.5 text-left font-display text-sm font-semibold text-accent sm:px-5"
                                >
                                    {area}
                                </th>
                            </tr>
                            {capabilities.map((capability) => (
                                <tr key={capability.action} className="border-t border-line/70">
                                    <th
                                        scope="row"
                                        className="px-4 py-2.5 text-left font-normal break-words text-fg sm:px-5"
                                    >
                                        {capability.action}
                                    </th>
                                    {USER_ROLES.map((role) => (
                                        <td key={role} className="px-1 py-2.5 text-center">
                                            <Allowed allowed={roleCan(capability, role)} />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    ))}
                </table>
                <p className="border-t border-line px-4 py-3 text-xs text-fg-soft sm:px-5">
                    Solo un administrador cambia el rol de una cuenta. El servidor aplica estos
                    permisos en cada acción.
                </p>
            </div>
        </details>
    )
}
