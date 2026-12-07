import type { ContentSection, SiteContent } from '@/@types/content'
import type {
    Category,
    CategorySlug,
    Concentration,
    Product,
    ProductGender,
    ProductTag,
} from '@/@types/product'

export type UserRole = 'ADMIN' | 'EDITOR' | 'SELLER'

export interface AuthUser {
    id: string
    email: string
    name: string
    role: UserRole
    createdAt: string
    updatedAt: string
}

/** Session timing returned with the user by login, refresh and `/auth/me`. */
export interface SessionInfo {
    /** Absolute expiry of the session cookie (ISO 8601, server clock). */
    expiresAt: string
    /** Seconds left when the response was sent; pairs with the local receive time. */
    expiresInSeconds: number
    /** Lifetime of a freshly issued session token. */
    ttlSeconds: number
    /** Inactivity limit before the "extend session?" prompt. */
    idleMinutes: number
    /** Countdown of that prompt before the session is closed. */
    promptSeconds: number
}

/** Body of `POST /auth/login`, `POST /auth/refresh` and `GET /auth/me`. */
export interface AdminSession extends AuthUser {
    session: SessionInfo
}

export interface LoginCredentials {
    email: string
    password: string
}

/** Admin view of a product: hidden products included, plus visibility and edit time. */
export interface AdminProduct extends Product {
    isActive: boolean
    updatedAt: string
}

export interface AdminProductQueryParams {
    search?: string
    category?: CategorySlug
    isActive?: boolean
    brand?: string
    page?: number
    pageSize?: number
}

export interface ProductVariantInput {
    /** Sent for an existing variant so orders and carts keep pointing to it. */
    id?: string
    label: string
    priceDelta: number
    volumeMl?: number | null
    stock: number
    /**
     * Edit only, existing variants: the stock the form was loaded with. The API keeps the
     * current count when `stock` equals it and answers 409 `STOCK_CHANGED` when orders moved it.
     */
    expectedStock?: number
}

/** Body of `POST /admin/products`; `PATCH` accepts any subset of it. */
export interface ProductInput {
    name: string
    slug?: string
    categorySlug: CategorySlug
    price: number
    /** `null` clears the "before" price on update. */
    compareAtPrice?: number | null
    /** Only for a product without variants; with variants the API uses their sum. */
    stock?: number
    /** Edit only, with `stock`: the count the form was loaded with (see the variants'). */
    expectedStock?: number
    /** `null` leaves the product without a brand. */
    brandSlug: string | null
    gender: ProductGender
    concentration: Concentration | null
    volumeMl: number | null
    notesTop: string[]
    notesHeart: string[]
    notesBase: string[]
    olfactoryFamily: string | null
    isFeatured: boolean
    sku: string | null
    description: string
    highlights: string[]
    tags: ProductTag[]
    variants: ProductVariantInput[]
    isActive: boolean
}

/** Admin view of a brand (`GET /admin/brands`): inactive ones included. */
export interface AdminBrand {
    slug: string
    name: string
    logoUrl: string | null
    description: string
    sortOrder: number
    isActive: boolean
    /** Visible products of the brand. */
    productCount: number
    /** Products of any visibility; a brand can only be deleted when this is 0. */
    totalProductCount: number
    createdAt: string
    updatedAt: string
}

/**
 * Body of `POST /admin/brands` (and `PATCH /admin/brands/:slug`, any subset). Sent as multipart
 * when a `logo` file is attached, as JSON otherwise (`logoUrl: null` removes the logo).
 */
export interface BrandInput {
    name: string
    slug?: string
    description: string
    sortOrder?: number
    isActive: boolean
    logoUrl?: string | null
    logo?: File | null
}

/** Admin view of a category: its menu position and every product, hidden ones included. */
export interface AdminCategory extends Category {
    sortOrder: number
    /** Products of any visibility; a category can only be deleted when this is 0. */
    totalProductCount: number
}

/**
 * Body of `POST /admin/categories`. Without `slug` the API derives it from the name. With an
 * `image` file it is sent as multipart/form-data.
 */
export interface CategoryCreateInput {
    name: string
    slug?: string
    tagline: string
    description: string
    colorHex: string
    sortOrder?: number
    /** New cover image (JPG, PNG, WebP or AVIF, at most 5 MB); wins over the other two. */
    image?: File | null
    /** External cover URL; `null` removes the cover. */
    imageUrl?: string | null
    /** `true` removes the current cover. */
    removeImage?: boolean
}

/** Body of `PATCH /admin/categories/:slug`; the slug itself cannot change. */
export type CategoryInput = Partial<Omit<CategoryCreateInput, 'slug'>>

/** One section of the site content as the admin sees it (`GET /admin/content`). */
export interface AdminContentSection<K extends ContentSection = ContentSection> {
    section: K
    value: SiteContent[K]
    /** True while nothing is stored and the built-in texts are shown. */
    isDefault: boolean
    /** ISO 8601; null for the built-in texts. */
    updatedAt: string | null
    updatedBy: { id: string; name: string } | null
}

export type AdminContent = { [K in ContentSection]: AdminContentSection<K> }
