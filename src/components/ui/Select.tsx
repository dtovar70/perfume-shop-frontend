import {
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ComponentPropsWithRef,
    type KeyboardEvent,
} from 'react'
import { cva } from 'class-variance-authority'
import { Check, ChevronDown } from 'lucide-react'

import {
    FIELD_BASE_CLASS,
    FIELD_ERROR_CLASS,
    FIELD_HINT_CLASS,
    FIELD_LABEL_CLASS,
    FIELD_MESSAGE_ERROR_CLASS,
} from '@/components/ui/field.styles'
import { OptionalMark } from '@/components/ui/OptionalMark'
import { cn } from '@/utils/cn'
import { SelectSheet } from '@/components/ui/SelectSheet'
import { useMediaQuery } from '@/utils/hooks/useMediaQuery'

/**
 * React installs its own `value` setter on every <select> node and remembers the last value
 * it wrote there. Assigning through that instance setter keeps its tracker in sync, so the
 * change event we dispatch right after is discarded as a no-op. Reaching for the prototype
 * setter leaves the tracker stale, which is precisely what makes React — and react-hook-form
 * riding on top of it — treat the dispatch as a genuine user change.
 */
const nativeValueSetter =
    typeof HTMLSelectElement === 'undefined'
        ? undefined
        : Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set

/** How long a typed prefix stays alive before the next keystroke starts a fresh search. */
const TYPEAHEAD_RESET_MS = 600

const PANEL_GAP_PX = 8
const PANEL_EDGE_PX = 4

/**
 * The list grows past a narrow trigger to fit its longest option, up to 22rem and never past
 * the viewport (keeping this gutter on each side). Longer labels still truncate.
 */
const PANEL_MAX_WIDTH = 'min(22rem, calc(100vw - 2rem))'
const VIEWPORT_GUTTER_PX = 16

const optionVariants = cva(
    'flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition duration-150',
    {
        variants: {
            isSelected: { true: 'text-accent', false: 'text-fg-soft' },
            isActive: { true: '', false: '' },
            isDisabled: { true: 'cursor-not-allowed opacity-45', false: '' },
        },
        compoundVariants: [
            { isSelected: true, isActive: true, class: 'bg-cherry-tint text-accent-strong' },
            { isSelected: true, isActive: false, class: 'bg-cherry-tint' },
            { isSelected: false, isActive: true, class: 'bg-elevated text-fg' },
        ],
        defaultVariants: { isSelected: false, isActive: false, isDisabled: false },
    },
)

export interface SelectOption {
    value: string
    label: string
    /** A quieter second line in the list (the trigger shows only the label). */
    description?: string
    disabled?: boolean
}

export interface SelectProps extends Omit<ComponentPropsWithRef<'select'>, 'id'> {
    label: string
    options: SelectOption[]
    /** Hides the label visually while keeping it available to screen readers. */
    hideLabel?: boolean
    hint?: string
    error?: string
    /** Adds a muted "(opcional)" suffix to the label. */
    optional?: boolean
    placeholder?: string
    /** On desktop, "below" overlays the form and keeps the list below the field. */
    placement?: 'auto' | 'below'
}

/**
 * A listbox we draw ourselves, because the native dropdown is painted by the operating
 * system and ignores every style we own.
 *
 * A real <select> stays mounted behind it, holding the value and the forwarded ref, so
 * `register()` and `event.target.value` keep working untouched at every call site — the
 * custom UI only drives that element and never becomes the source of truth.
 *
 * On phones and touch screens the list opens as a bottom sheet (`SelectSheet`) with big rows,
 * instead of the operating system's picker, which ignores the store's design (and on desktop
 * browsers emulating a phone shows a bare white list).
 */
export function Select({
    label,
    options,
    hideLabel = false,
    hint,
    error,
    optional = false,
    placeholder,
    placement = 'auto',
    className,
    ref,
    ...rest
}: SelectProps) {
    const fieldId = useId()
    const labelId = `${fieldId}-label`
    const listboxId = `${fieldId}-listbox`
    const hintId = `${fieldId}-hint`
    const errorId = `${fieldId}-error`

    const selectRef = useRef<HTMLSelectElement>(null)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const listRef = useRef<HTMLUListElement>(null)
    const typeahead = useRef({ query: '', timer: 0 })

    const [isOpen, setIsOpen] = useState(false)
    const [panel, setPanel] = useState({ dropUp: false, width: 0, left: 0, maxHeight: 0, top: 0 })
    const [activeIndex, setActiveIndex] = useState(-1)
    const [selectedValue, setSelectedValue] = useState(() => {
        if (rest.value !== undefined) return String(rest.value)
        if (rest.defaultValue !== undefined) return String(rest.defaultValue)
        return placeholder ? '' : (options[0]?.value ?? '')
    })

    const isDisabled = rest.disabled === true
    // Phones and touch screens get the bottom sheet; desktop keeps the anchored dropdown.
    const isSheet = useMediaQuery('(max-width: 767px), (pointer: coarse)')
    const overlayBelow = placement === 'below'
    const describedBy = error ? errorId : hint ? hintId : undefined
    const selectedOption = options.find((option) => option.value === selectedValue)

    const enabledBounds = useMemo(() => {
        const first = options.findIndex((option) => !option.disabled)
        let last = -1
        for (let index = options.length - 1; index >= 0; index -= 1) {
            if (!options[index]?.disabled) {
                last = index
                break
            }
        }
        return { first, last }
    }, [options])

    /** Keeps the forwarded ref (react-hook-form's, usually) and our own pointing at one node. */
    const attachSelect = useCallback(
        (node: HTMLSelectElement | null) => {
            selectRef.current = node
            if (typeof ref === 'function') ref(node)
            else if (ref) ref.current = node
        },
        [ref],
    )

    /*
     * Form libraries seed the field by writing straight to the DOM node, with no re-render to
     * observe, so the element itself is the only trustworthy value. Mirror it back after every
     * render until the two agree; comparing first keeps this from looping.
     *
     * A dependency list would defeat the point: `setValue()` and `reset()` also land straight
     * on the node without rendering us, and a deps-gated effect would never see them.
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useLayoutEffect(() => {
        const node = selectRef.current
        if (node && node.value !== selectedValue) setSelectedValue(node.value)
    })

    const commit = useCallback((nextValue: string) => {
        const node = selectRef.current
        if (!node) return
        nativeValueSetter?.call(node, nextValue)
        node.dispatchEvent(new Event('change', { bubbles: true }))
        setSelectedValue(node.value)
    }, [])

    const openList = useCallback(
        (landOn: 'selected' | 'first' | 'last' = 'selected') => {
            if (isDisabled || options.length === 0) return
            const selectedIndex = options.findIndex(
                (option) => option.value === selectedValue && !option.disabled,
            )
            const fallback = landOn === 'last' ? enabledBounds.last : enabledBounds.first
            setActiveIndex(landOn === 'selected' && selectedIndex >= 0 ? selectedIndex : fallback)
            setIsOpen(true)
        },
        [enabledBounds, isDisabled, options, selectedValue],
    )

    const closeList = useCallback(() => {
        setIsOpen(false)
        setActiveIndex(-1)
    }, [])

    const stepActive = useCallback(
        (step: number) => {
            const total = options.length
            if (total === 0) return
            setActiveIndex((current) => {
                let index = current
                for (let hop = 0; hop < total; hop += 1) {
                    index = (((index + step) % total) + total) % total
                    if (!options[index]?.disabled) return index
                }
                return current
            })
        },
        [options],
    )

    const selectActive = useCallback(() => {
        const option = options[activeIndex]
        if (!option || option.disabled) return
        commit(option.value)
        closeList()
        triggerRef.current?.focus()
    }, [activeIndex, closeList, commit, options])

    /** Jumping by typed prefix, the one native-select habit worth keeping. */
    const runTypeahead = useCallback(
        (character: string) => {
            window.clearTimeout(typeahead.current.timer)
            const query = (typeahead.current.query + character).toLowerCase()
            typeahead.current.query = query
            typeahead.current.timer = window.setTimeout(() => {
                typeahead.current.query = ''
            }, TYPEAHEAD_RESET_MS)

            const matchIndex = options.findIndex(
                (option) => !option.disabled && option.label.toLowerCase().startsWith(query),
            )
            const matched = options[matchIndex]
            if (!matched) return
            if (isOpen) setActiveIndex(matchIndex)
            else commit(matched.value)
        },
        [commit, isOpen, options],
    )

    useEffect(() => () => window.clearTimeout(typeahead.current.timer), [])

    /* Pointer down rather than click: the list should be gone before the next widget reacts. */
    // The sheet is portaled outside this root and handles its own dismissal.
    useEffect(() => {
        if (!isOpen || isSheet) return
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) closeList()
        }
        document.addEventListener('pointerdown', onPointerDown)
        return () => document.removeEventListener('pointerdown', onPointerDown)
    }, [closeList, isOpen, isSheet])

    /*
     * Measured rather than stretched: callers size the control through `className`, so the
     * containing block is wider than the trigger and `inset-x-0` would hang the panel past it.
     * The list is at least as wide as the trigger and grows to fit its options (up to
     * `PANEL_MAX_WIDTH`), moving left when it would cross the viewport's right edge. The same
     * measurement decides the direction, since a field near the fold would otherwise drop its
     * list off-screen.
     */
    useLayoutEffect(() => {
        const trigger = triggerRef.current
        const list = listRef.current
        if (!isOpen || isSheet || !trigger || !list) return
        // A scrollable form can end well above the viewport, as it does at a dialog footer.
        const clippingParents: HTMLElement[] = []
        for (let parent = list.parentElement; parent; parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowY !== 'visible') clippingParents.push(parent)
        }

        const measure = () => {
            const rect = trigger.getBoundingClientRect()
            let top = 0
            let bottom = window.innerHeight
            for (const parent of clippingParents) {
                const parentTop = parent.getBoundingClientRect().top + parent.clientTop
                top = Math.max(top, parentTop)
                bottom = Math.min(bottom, parentTop + parent.clientHeight)
            }
            const spaceAbove = rect.top - top
            // The fixed list stays in the dialog's top layer and uses the viewport below it.
            const spaceBelow = (overlayBelow ? window.innerHeight : bottom) - rect.bottom
            const fullHeight = list.scrollHeight + list.offsetHeight - list.clientHeight
            const dropUp =
                !overlayBelow &&
                spaceBelow < fullHeight + PANEL_GAP_PX + PANEL_EDGE_PX &&
                spaceAbove > spaceBelow
            // Rendered at max-content (capped), with at least the width of the trigger.
            const listWidth = Math.max(rect.width, list.offsetWidth)
            const viewportLeft = Math.max(
                VIEWPORT_GUTTER_PX,
                Math.min(rect.left, window.innerWidth - VIEWPORT_GUTTER_PX - listWidth),
            )
            const containerLeft = list.offsetParent?.getBoundingClientRect().left ?? 0
            setPanel({
                dropUp,
                width: rect.width,
                left: overlayBelow ? viewportLeft : viewportLeft - containerLeft,
                maxHeight: Math.max(
                    0,
                    (dropUp ? spaceAbove : spaceBelow) - PANEL_GAP_PX - PANEL_EDGE_PX,
                ),
                top: rect.bottom + PANEL_GAP_PX,
            })
        }
        measure()
        window.addEventListener('resize', measure)
        window.addEventListener('scroll', measure)
        for (const parent of clippingParents) parent.addEventListener('scroll', measure)
        return () => {
            window.removeEventListener('resize', measure)
            window.removeEventListener('scroll', measure)
            for (const parent of clippingParents) parent.removeEventListener('scroll', measure)
        }
    }, [isOpen, isSheet, overlayBelow])

    /* Focus never leaves the trigger, so the active row has to be scrolled into view by hand. */
    useEffect(() => {
        if (!isOpen || activeIndex < 0) return
        const list = listRef.current
        const row = list?.children[activeIndex]
        if (!list || !(row instanceof HTMLElement)) return
        const rowBottom = row.offsetTop + row.offsetHeight
        if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
        else if (rowBottom > list.scrollTop + list.clientHeight) {
            list.scrollTop = rowBottom - list.clientHeight
        }
    }, [activeIndex, isOpen])

    const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        switch (event.key) {
            case 'ArrowDown':
                event.preventDefault()
                if (isOpen) stepActive(1)
                else openList()
                return
            case 'ArrowUp':
                event.preventDefault()
                if (isOpen) stepActive(-1)
                else openList('last')
                return
            case 'Home':
                if (!isOpen) return
                event.preventDefault()
                setActiveIndex(enabledBounds.first)
                return
            case 'End':
                if (!isOpen) return
                event.preventDefault()
                setActiveIndex(enabledBounds.last)
                return
            case 'Enter':
            case ' ':
                event.preventDefault()
                if (isOpen) selectActive()
                else openList()
                return
            case 'Escape':
                if (!isOpen) return
                event.preventDefault()
                closeList()
                return
            case 'Tab':
                if (isOpen) closeList()
                return
            default:
                if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
                    event.preventDefault()
                    runTypeahead(event.key)
                }
        }
    }

    return (
        <div ref={rootRef} className="flex w-full flex-col gap-1.5">
            <span id={labelId} className={cn(FIELD_LABEL_CLASS, hideLabel && 'sr-only')}>
                {label}
                {optional ? <OptionalMark /> : null}
            </span>

            <div className="relative">
                {/*
                 * The real control: it owns the value, the name and the forwarded ref, but it is
                 * pulled out of the accessibility tree and the tab order so the button below is
                 * the only thing a keyboard or a screen reader ever meets.
                 */}
                <select
                    ref={attachSelect}
                    {...rest}
                    onChange={(event) => {
                        setSelectedValue(event.target.value)
                        rest.onChange?.(event)
                    }}
                    tabIndex={-1}
                    aria-hidden
                    className="pointer-events-none absolute bottom-0 left-4 size-0 opacity-0"
                >
                    {placeholder ? (
                        <option value="" hidden>
                            {placeholder}
                        </option>
                    ) : null}
                    {options.map((option) => (
                        <option key={option.value} value={option.value} disabled={option.disabled}>
                            {option.label}
                        </option>
                    ))}
                </select>

                <button
                    ref={triggerRef}
                    type="button"
                    role="combobox"
                    disabled={rest.disabled}
                    aria-labelledby={labelId}
                    aria-controls={listboxId}
                    aria-expanded={isOpen}
                    aria-haspopup={isSheet ? 'dialog' : 'listbox'}
                    aria-required={rest.required}
                    aria-invalid={error ? true : undefined}
                    aria-activedescendant={
                        isOpen && !isSheet && activeIndex >= 0
                            ? `${fieldId}-option-${activeIndex}`
                            : undefined
                    }
                    aria-describedby={describedBy}
                    onClick={() => (isOpen ? closeList() : openList())}
                    onKeyDown={onTriggerKeyDown}
                    className={cn(
                        FIELD_BASE_CLASS,
                        'flex h-11 items-center justify-between gap-3 rounded-xl px-4 text-left outline-none',
                        'enabled:hover:border-cherry-500/30',
                        isOpen && 'border-cherry-500/50 ring-4 ring-cherry-500/30',
                        error && FIELD_ERROR_CLASS,
                        className,
                    )}
                >
                    <span className={cn('truncate', !selectedOption && 'text-fg-muted')}>
                        {selectedOption?.label ?? placeholder ?? ''}
                    </span>
                    <ChevronDown
                        aria-hidden="true"
                        className={cn(
                            'size-4 shrink-0 text-fg-soft transition duration-200',
                            isOpen && 'rotate-180 text-accent',
                        )}
                    />
                </button>

                {isOpen && isSheet ? (
                    <SelectSheet
                        title={label}
                        options={options}
                        selectedValue={selectedValue}
                        onSelect={commit}
                        onClose={closeList}
                    />
                ) : null}

                {isOpen && !isSheet ? (
                    <ul
                        ref={listRef}
                        id={listboxId}
                        role="listbox"
                        aria-labelledby={labelId}
                        /* Keep the press from pulling focus off the trigger that drives the keys. */
                        onMouseDown={(event) => event.preventDefault()}
                        style={{
                            left: panel.left,
                            top: overlayBelow ? panel.top : undefined,
                            minWidth: panel.width || undefined,
                            maxWidth: PANEL_MAX_WIDTH,
                            maxHeight: panel.width ? `min(15rem, ${panel.maxHeight}px)` : undefined,
                        }}
                        className={cn(
                            'z-30 max-h-60 w-max overflow-y-auto overscroll-contain',
                            'animate-select-pop space-y-0.5 rounded-2xl border border-line bg-surface p-1.5 shadow-lift',
                            overlayBelow && 'fixed origin-top',
                            !overlayBelow &&
                                (panel.dropUp
                                    ? 'absolute bottom-full mb-2 origin-bottom'
                                    : 'absolute top-full mt-2 origin-top'),
                        )}
                    >
                        {options.map((option, index) => {
                            const isSelected = option.value === selectedValue
                            return (
                                <li
                                    key={option.value}
                                    id={`${fieldId}-option-${index}`}
                                    role="option"
                                    aria-selected={isSelected}
                                    aria-disabled={option.disabled}
                                    onMouseEnter={() => !option.disabled && setActiveIndex(index)}
                                    onClick={() => {
                                        if (option.disabled) return
                                        commit(option.value)
                                        closeList()
                                        triggerRef.current?.focus()
                                    }}
                                    className={optionVariants({
                                        isSelected,
                                        isActive: index === activeIndex,
                                        isDisabled: option.disabled === true,
                                    })}
                                >
                                    {option.description ? (
                                        <span className="flex min-w-0 flex-col gap-0.5">
                                            <span className="truncate">{option.label}</span>
                                            <span className="text-xs leading-snug font-normal text-fg-soft">
                                                {option.description}
                                            </span>
                                        </span>
                                    ) : (
                                        <span className="truncate">{option.label}</span>
                                    )}
                                    {isSelected ? (
                                        <Check aria-hidden="true" className="size-4 shrink-0" />
                                    ) : null}
                                </li>
                            )
                        })}
                    </ul>
                ) : null}
            </div>

            {error ? (
                <p id={errorId} role="alert" className={FIELD_MESSAGE_ERROR_CLASS}>
                    {error}
                </p>
            ) : hint ? (
                <p id={hintId} className={FIELD_HINT_CLASS}>
                    {hint}
                </p>
            ) : null}
        </div>
    )
}
