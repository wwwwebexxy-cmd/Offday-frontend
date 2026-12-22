import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { useEffect } from "react";
import "./../styles/ProductCard.css";
import { FaHeart } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Wishlist_post, Wishlist_delete } from "../../wishlist/api/Wishlisht_Api";
import WishlistQuery from "../../wishlist/queries/WishlistQuery";
import { addToCart_Post } from "../../single product/api/AddToCart_Api";
import { getImageUrl } from "../../../utils/imageUrl";
import showToast from "../../../utils/toast";
import defaultImage from "../../../assets/image-not-available-optimized.webp";
import { hasAuthSession } from "../../auth/authUtils";
import DirhamAmount from "../../../components/DirhamAmount";
import ProductHighlightRail from "../../home/components/ProductHighlightRail";
import { getProductDetailsPath } from "../../../utils/productUrl";

const hasValue = (value) => value !== null && value !== undefined && value !== "";

function getFirstVariant(product) {
    return product?.variants?.[0] || null;
}

function getFirstUnit(variant) {
    if (!variant || variant.price_type === "single") return null;
    return variant.sizes?.[0] || variant.units?.[0] || null;
}

function getVariantLabel(variant) {
    if (!variant) return "";
    if (typeof variant.color === "string") return variant.color;
    return variant.color?.name || variant.color_name || "";
}

function getProductSelection(product) {
    const variant = getFirstVariant(product) || (hasValue(product?.default_variant_id)
        ? { id: product.default_variant_id, price_type: hasValue(product.default_variant_unit_id) ? "multiple" : "single" }
        : null);
    const unit = getFirstUnit(variant) || (hasValue(product?.default_variant_unit_id)
        ? { id: product.default_variant_unit_id, stock: product.stock }
        : null);
    return { variant, unit };
}

function getProductImage(product, variant) {
    // A variant image is color-specific. Prefer its selected primary image so
    // a generic/product-level image cannot hide the color's primary image in
    // category and subcategory listings.
    return variant?.images?.find((item) => item.is_primary)?.image
        || variant?.images?.[0]?.image
        || product?.image
        || product?.product_image;
}

function getAvailability(product, variant, unit) {
    // A card can represent one color, so use that variant's stock before the
    // aggregate product-level availability.
    const stock = unit?.stock ?? variant?.stock ?? product?.stock;
    if (hasValue(stock)) return Number(stock) > 0 ? "In stock" : "Out of stock";

    if (hasValue(product?.availability)) return String(product.availability);
    if (hasValue(product?.stock_status)) return String(product.stock_status);
    if (product?.in_stock === true) return "In stock";
    if (product?.in_stock === false) return "Out of stock";
    if (product?.is_available === false) return "Out of stock";
    return "Availability varies";
}

function getPricing(product, variant, unit) {
    const selectedPrice = unit?.price ?? variant?.price;
    const selectedDiscountedPrice = unit?.discounted_price ?? variant?.discounted_price;
    const hasVariantSelection = Boolean(variant);
    const hasOffer = hasVariantSelection
        ? variant?.has_offer === true || unit?.has_offer === true
        : product?.has_offer === true
            || (hasValue(product?.discount_percentage) && Number(product.discount_percentage) > 0);
    const originalPrice = selectedPrice
        ?? (hasVariantSelection ? null : product?.original_price ?? product?.starting_price);
    const discountedPrice = selectedDiscountedPrice
        ?? (hasVariantSelection ? null : product?.discounted_price);
    const currentPrice = discountedPrice
        ?? selectedPrice
        ?? product?.current_price
        ?? product?.starting_price;
    const discountType = String(
        unit?.offer_discount_type
        ?? variant?.offer_discount_type
        ?? product?.offer_discount_type
        ?? product?.offer?.discount_type
        ?? ""
    ).toUpperCase();
    const offerDiscountValue = Number(
        unit?.offer_discount_value
        ?? variant?.offer_discount_value
        ?? (hasVariantSelection ? "" : product?.offer_discount_value)
    );
    const configuredDiscountValue = Number.isFinite(offerDiscountValue) && offerDiscountValue > 0 ? offerDiscountValue : null;
    const reportedDiscountAmount = unit?.discount_amount
        ?? variant?.discount_amount
        ?? (hasVariantSelection ? null : product?.discount_amount);
    const discountAmount = hasOffer && hasValue(reportedDiscountAmount)
        ? Number(reportedDiscountAmount)
        : hasOffer && Number.isFinite(Number(originalPrice)) && Number.isFinite(Number(currentPrice))
            ? Math.max(Number(originalPrice) - Number(currentPrice), 0)
            : 0;

    return { originalPrice, currentPrice, discountedPrice, hasOffer, discountType, discountAmount, configuredDiscountValue };
}

function getCardItems(products, expandVariants) {
    return products.flatMap((product) => {
        if (!expandVariants) {
            const { variant, unit } = getProductSelection(product);
            return [{ product, variant, unit, key: product.id }];
        }

        const variants = Array.isArray(product?.variants) ? product.variants : [];
        if (!variants.length) {
            return [{ product, variant: null, unit: null, key: product.id }];
        }

        return variants.map((variant, index) => ({
            product,
            variant,
            unit: getFirstUnit(variant),
            key: `${product.id}-${variant.id || index}`,
        }));
    });
}

function Product_card({ products = [], isLoading, error, page = 1, pageSize = 14, count = 0, onPageChange, showPagination = true, compact = false, expandVariants = false }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: rawWishlist = [], refetch } = WishlistQuery();
    const wishdata = Array.isArray(rawWishlist) ? rawWishlist : rawWishlist?.results || [];
    const cardItems = getCardItems(products, expandVariants);
    const totalPages = Math.max(1, Math.ceil(Number(count || products.length) / pageSize));

    useEffect(() => { if (!compact) window.scrollTo(0, 0); }, [compact, page]);

    const addToWishlist = async (product, event, selectedVariant, selectedUnit) => {
        event.stopPropagation();

        if (!hasAuthSession()) {
            showToast.info("Please login to continue");
            navigate("/login");
            return;
        }

        const { variant: firstVariant, unit: firstUnit } = selectedVariant
            ? { variant: selectedVariant, unit: selectedUnit }
            : getProductSelection(product);
        if (!firstVariant || (firstVariant.price_type !== "single" && !firstUnit)) {
            showToast.error("Variant not available");
            return;
        }

        const wishlistItem = wishdata.find((item) => String(item.variant) === String(firstVariant.id) && String(item.variant_size ?? "") === String(firstUnit?.id ?? ""));
        try {
            if (wishlistItem) {
                await Wishlist_delete(wishlistItem.id);
                showToast.success("Product removed from wishlist");
            } else {
                await Wishlist_post({ variant: firstVariant.id, variant_size: firstUnit ? firstUnit.id : null });
                showToast.success("Product added to wishlist");
            }
            await refetch();
        } catch (requestError) {
            showToast.error(requestError?.response?.data?.detail || "Could not update wishlist");
        }
    };

    if (isLoading) {
        return <div className="catalog-container homepage-product-catalog"><section className="products shop-many-products">{Array.from({ length: 8 }).map((_, index) => <div className="product_card skeleton-card" key={index}><div className="product_img skeleton"></div><div className="product_info"><div className="skeleton skeleton-text category-skeleton"></div><div className="skeleton skeleton-text title-skeleton"></div><div className="skeleton skeleton-text price-skeleton"></div></div></div>)}</section></div>;
    }
    if (error) return <p className="error-state">Unable to load products. Please try again.</p>;
    if (!cardItems.length) {
        return (
            <div className="catalog-container homepage-product-catalog">
                <p className="no-products">No products are available yet. Please check back soon.</p>
            </div>
        );
    }

    return <div className="catalog-container homepage-product-catalog"><section className={`products ${cardItems.length <= 3 ? "shop-few-products" : "shop-many-products"}`}>
        {cardItems.map(({ product, variant, unit, key }) => {
            const isWishlisted = !!wishdata.find((item) => String(item.variant) === String(variant?.id) && String(item.variant_size ?? "") === String(unit?.id ?? ""));
            const { originalPrice, currentPrice, discountedPrice, hasOffer, discountType, discountAmount, configuredDiscountValue } = getPricing(product, variant, unit);
            const image = getProductImage(product, variant);
            const variantLabel = getVariantLabel(variant);
            const displayPrice = hasOffer && hasValue(discountedPrice) ? discountedPrice : currentPrice;
            const showOriginalPrice = hasOffer && hasValue(originalPrice) && hasValue(displayPrice) && String(originalPrice) !== String(displayPrice);
            const savingsPercentage = showOriginalPrice
                ? Math.round(((Number(originalPrice) - Number(displayPrice)) / Number(originalPrice)) * 100)
                : 0;
            const savingsLabel = discountType === "FIXED"
                ? <><span>Save </span><DirhamAmount value={configuredDiscountValue ?? discountAmount} /></>
                : `Save ${configuredDiscountValue ?? savingsPercentage}%`;
            const availability = getAvailability(product, variant, unit);

            const openProduct = () => {
                const query = new URLSearchParams();
                if (variant?.id) query.set("variant", String(variant.id));
                if (unit?.id) query.set("size", String(unit.id));
                navigate(`${getProductDetailsPath(product)}${query.toString() ? `?${query.toString()}` : ""}`);
            };
            const openProductWithKeyboard = (event) => {
                if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                openProduct();
            };
            const quickAdd = async (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!variant?.id || (variant.price_type !== "single" && !unit?.id)) {
                    openProduct();
                    return;
                }
                if (/out of stock|unavailable/i.test(availability)) {
                    showToast.info("This item is currently out of stock.");
                    return;
                }

                try {
                    await addToCart_Post(
                        { variant: variant.id, variant_size: unit?.id ?? null, quantity: 1 },
                        {
                            product,
                            productId: product.id,
                            variant,
                            unit,
                            image,
                            currentPrice: displayPrice,
                            originalPrice: originalPrice ?? displayPrice,
                            stock: unit?.stock ?? variant?.stock ?? product?.stock ?? null,
                            color: getVariantLabel(variant),
                            size: unit?.unit?.name ?? unit?.size?.name,
                            unitType: unit?.unit?.unit_type?.name ?? unit?.size?.unit_type?.name,
                            shippingFee: product?.shipping_fee,
                        },
                    );
                    await queryClient.invalidateQueries({ queryKey: ["cartProduct"] });
                    showToast.success("Added to your bag");
                } catch (error) {
                    showToast.error(error?.response?.data?.detail || error?.message || "Could not add this item to your bag.");
                }
            };

            return <article className="product_card" key={key} role="link" tabIndex={0} aria-label={`View ${product.name || "product"}${variantLabel ? ` in ${variantLabel}` : ""}`} onClick={openProduct} onKeyDown={openProductWithKeyboard}>
                <div className="product_img">
                    {(product.marketing_highlights?.length || (hasOffer && showOriginalPrice)) ? (
                        <div className="product-image-topbar">
                            <ProductHighlightRail highlights={product.marketing_highlights} placement="badge" />
                            {hasOffer && showOriginalPrice && <div className="offer-badge">{discountType === "FIXED" ? <><DirhamAmount value={configuredDiscountValue ?? discountAmount} /> OFF</> : `${configuredDiscountValue ?? savingsPercentage}% OFF`}</div>}
                        </div>
                    ) : null}
                    <div className="product-image-stage">
                        <img src={image ? getImageUrl(image) : defaultImage} alt={product.name || "Product"} loading="lazy" decoding="async" />
                        <button
                            type="button"
                            className="quick-add-bar"
                            onClick={quickAdd}
                            disabled={/out of stock|unavailable/i.test(availability)}
                        >
                            {/out of stock|unavailable/i.test(availability) ? "OUT OF STOCK" : "QUICK ADD +"}
                        </button>
                    </div>
                    <button className={`favorite_btn ${isWishlisted ? "active" : ""}`} onClick={(event) => addToWishlist(product, event, variant, unit)} aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}><FaHeart /></button>
                </div>
                <div className="product_info">
                    <span className="product-category">{product.category?.name || product.brand?.name || ""}</span>
                    <h3 className="product-title">{product.name}</h3>
                    {variantLabel && <span className="product-variant-label">Color: {variantLabel}</span>}
                    <div className="product-footer">
                        <div className="price-box">
                            {showOriginalPrice && discountAmount > 0 && <span className="price-savings">{savingsLabel}</span>}
                            {showOriginalPrice ? (
                                <span className="old-price"><DirhamAmount value={originalPrice} fallback="Price unavailable" /></span>
                            ) : null}
                            <span className={showOriginalPrice ? "new-price" : "price"}>
                                <DirhamAmount value={displayPrice} fallback="Price unavailable" />
                            </span>
                        </div>
                    </div>
                    <span className={`product-availability ${availability.toLowerCase().includes("out") ? "is-unavailable" : ""}`}>{availability}</span>
                </div>
            </article>;
        })}
    </section>
    {showPagination && totalPages > 1 && <div className="pagination-wrapper" aria-label="Product pages"><div className="numbers"><button type="button" aria-label="Previous page" className="page-num pagination-arrow" disabled={page <= 1} onClick={() => onPageChange?.(page - 1)}><FiChevronLeft aria-hidden="true" /></button>{Array.from({ length: totalPages }, (_, index) => index + 1).slice(Math.max(0, page - 3), Math.min(totalPages, page + 2)).map((number) => <button type="button" key={number} className={`page-num ${page === number ? "active" : ""}`} onClick={() => onPageChange?.(number)}>{number}</button>)}<button type="button" aria-label="Next page" className="page-num pagination-arrow" disabled={page >= totalPages} onClick={() => onPageChange?.(page + 1)}><FiChevronRight aria-hidden="true" /></button></div></div>}
    </div>;
}

export default Product_card;
