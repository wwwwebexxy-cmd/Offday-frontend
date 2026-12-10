import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { addToCart_Post } from "../../single product/api/AddToCart_Api";
import { getProductDetailsPath } from "../../../utils/productUrl";
import { getImageUrl } from "../../../utils/imageUrl";
import showToast from "../../../utils/toast";
import ProductMessageRail from "../../home/components/ProductMessageRail";
import ComboOffersQuery from "../../offers/queries/ComboOffersQuery";
import "./offdayProductCard.css";

function getVariant(product) {
    const variants = Array.isArray(product?.variants) ? product.variants : [];
    const matchingDefault = variants.find((variant) => String(variant.id) === String(product?.default_variant_id));
    return matchingDefault || variants[0] || (product?.default_variant_id ? { id: product.default_variant_id } : null);
}

function getVariantUnit(product, variant) {
    const units = variant?.sizes || variant?.units || [];
    return units.find((unit) => String(unit.id) === String(product?.default_variant_unit_id)) || units[0] || null;
}

function getProductImage(product, variant) {
    const primary = variant?.images?.find((image) => image.is_primary)?.image;
    return product?.product_image || primary || variant?.images?.[0]?.image || product?.image || null;
}

function getProductPrice(product, variant, unit) {
    return product?.discounted_price
        ?? product?.current_price
        ?? product?.starting_price
        ?? unit?.discounted_price
        ?? unit?.price
        ?? variant?.discounted_price
        ?? variant?.price
        ?? null;
}

function getProductStock(product, variant, unit) {
    if (typeof product?.in_stock === "boolean") return product.in_stock;
    const stock = unit?.stock ?? variant?.stock ?? product?.stock;
    return stock === undefined || stock === null ? true : Number(stock) > 0;
}

function OffdayProductCard({ product }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { data: comboOffers = [] } = ComboOffersQuery();
    const [comboQuickAddOpen, setComboQuickAddOpen] = useState(false);
    const [comboVariantId, setComboVariantId] = useState("");
    const [comboUnitId, setComboUnitId] = useState("");
    const [comboAdding, setComboAdding] = useState(false);
    const variant = useMemo(() => getVariant(product), [product]);
    const unit = useMemo(() => getVariantUnit(product, variant), [product, variant]);
    const image = getProductImage(product, variant);
    const price = getProductPrice(product, variant, unit);
    const inStock = getProductStock(product, variant, unit);
    const badge = product?.marketing_highlights?.[0]?.text || product?.key_features?.[0] || "";
    const details = product?.description?.split(/[.\n]/)[0] || product?.subcategory?.name || "Everyday fit";
    const productPath = getProductDetailsPath(product);
    const comboOffer = useMemo(
        () => comboOffers.find((offer) => (offer.combo_products || []).some((item) => String(item.id) === String(product.id))),
        [comboOffers, product.id],
    );
    const comboPartner = useMemo(
        () => (comboOffer?.combo_products || []).find((item) => String(item.id) !== String(product.id)) || null,
        [comboOffer, product.id],
    );
    const availableComboVariants = useMemo(
        () => (comboPartner?.variants || []).filter((item) => {
            if (item.price_type === "multiple") return (item.sizes || []).some((size) => Number(size.stock) > 0);
            return Number(item.stock) > 0;
        }),
        [comboPartner],
    );
    const selectedComboVariant = useMemo(
        () => availableComboVariants.find((item) => String(item.id) === String(comboVariantId)) || availableComboVariants[0] || null,
        [availableComboVariants, comboVariantId],
    );
    const availableComboUnits = useMemo(
        () => (selectedComboVariant?.sizes || []).filter((item) => Number(item.stock) > 0),
        [selectedComboVariant],
    );
    const selectedComboUnit = useMemo(
        () => availableComboUnits.find((item) => String(item.id) === String(comboUnitId)) || availableComboUnits[0] || null,
        [availableComboUnits, comboUnitId],
    );

    useEffect(() => {
        if (selectedComboVariant && !availableComboVariants.some((item) => String(item.id) === String(comboVariantId))) {
            setComboVariantId(String(selectedComboVariant.id));
        }
    }, [availableComboVariants, comboVariantId, selectedComboVariant]);

    useEffect(() => {
        if (selectedComboUnit && !availableComboUnits.some((item) => String(item.id) === String(comboUnitId))) {
            setComboUnitId(String(selectedComboUnit.id));
        }
    }, [availableComboUnits, comboUnitId, selectedComboUnit]);

    const quickAdd = async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!inStock) return;
        if (!variant?.id || (variant.price_type === "multiple" && !unit?.id)) {
            navigate(productPath);
            return;
        }

        if (comboOffer && comboPartner) {
            if ((comboOffer.combo_products || []).length > 2) {
                navigate(productPath);
                return;
            }
            if (!availableComboVariants.length) {
                showToast.error("The other product in this combo is currently out of stock.");
                return;
            }
            setComboQuickAddOpen(true);
            return;
        }

        try {
            await addToCart_Post(
                { variant: variant.id, variant_size: unit?.id ?? null },
                {
                    product,
                    productId: product.id,
                    variant,
                    unit,
                    image,
                    currentPrice: price,
                    originalPrice: unit?.price ?? variant?.price ?? product?.price ?? price,
                    stock: unit?.stock ?? variant?.stock ?? product?.stock ?? null,
                    color: variant?.color?.name,
                    size: unit?.unit?.name ?? unit?.size?.name,
                    unitType: unit?.unit?.unit_type?.name ?? unit?.size?.unit_type?.name,
                    shippingFee: product?.shipping_fee,
                },
            );
            await queryClient.invalidateQueries({ queryKey: ["cartProduct"] });
            showToast.success("Added to your bag");
        } catch (error) {
            showToast.error(error?.response?.data?.detail || "Could not add this item to your bag");
        }
    };

    const addComboToBag = async () => {
        if (!comboOffer || !comboPartner || !variant?.id || !selectedComboVariant) return;
        const partnerUnit = selectedComboVariant.price_type === "multiple" ? selectedComboUnit : null;
        if (selectedComboVariant.price_type === "multiple" && !partnerUnit?.id) return;
        const partnerImage = getProductImage(comboPartner, selectedComboVariant) || comboPartner.image;
        const partnerPrice = Number(getProductPrice(comboPartner, selectedComboVariant, partnerUnit) ?? 0);
        const partnerPayload = {
            variant: selectedComboVariant.id,
            variant_size: partnerUnit?.id ?? null,
            quantity: 1,
        };

        try {
            setComboAdding(true);
            await addToCart_Post(
                { variant: variant.id, variant_size: unit?.id ?? null, quantity: 1 },
                {
                    comboOffer: { ...comboOffer, other_product: comboPartner },
                    comboProductIds: [product.id, comboPartner.id],
                    comboPayload: {
                        combo_offer_id: comboOffer.id,
                        combo_variant: selectedComboVariant.id,
                        combo_variant_size: partnerUnit?.id ?? null,
                    },
                    comboItems: [{
                        payload: partnerPayload,
                        snapshot: {
                            product: comboPartner,
                            productId: comboPartner.id,
                            variant: selectedComboVariant,
                            unit: partnerUnit,
                            name: comboPartner.name,
                            image: partnerImage,
                            color: selectedComboVariant.color?.name,
                            size: partnerUnit?.unit?.name,
                            unitType: partnerUnit?.unit?.unit_type?.name,
                            currentPrice: partnerPrice,
                            originalPrice: Number(partnerUnit?.price ?? selectedComboVariant.price ?? partnerPrice),
                            stock: partnerUnit?.stock ?? selectedComboVariant.stock,
                        },
                    }],
                    product,
                    productId: product.id,
                    variant,
                    unit,
                    image,
                    currentPrice: price,
                    originalPrice: unit?.price ?? variant?.price ?? product?.price ?? price,
                    stock: unit?.stock ?? variant?.stock ?? product?.stock ?? null,
                    color: variant?.color?.name,
                    size: unit?.unit?.name,
                    unitType: unit?.unit?.unit_type?.name,
                    shippingFee: product?.shipping_fee,
                },
            );
            await queryClient.invalidateQueries({ queryKey: ["cartProduct"] });
            setComboQuickAddOpen(false);
            showToast.success("Both combo products added to your bag");
        } catch (error) {
            showToast.error(error?.response?.data?.detail || "Could not add this combo to your bag");
        } finally {
            setComboAdding(false);
        }
    };

    return (
        <>
        <article className="offday-product-card">
            <div className="offday-product-media">
                <Link className="offday-product-image" to={productPath} aria-label={`View ${product.name}`}>
                    {badge && <span className="offday-product-badge">{badge}</span>}
                    {image ? (
                        <img src={getImageUrl(image)} alt={product.name} loading="lazy" decoding="async" />
                    ) : (
                        <span className="offday-product-image-empty" aria-hidden="true">OFFDAY</span>
                    )}
                </Link>
                <button
                    className="offday-quick-add"
                    type="button"
                    onClick={quickAdd}
                    disabled={!inStock}
                >
                    {inStock ? comboOffer ? (comboOffer.combo_products || []).length > 2 ? "VIEW COMBO +" : "QUICK ADD COMBO +" : "QUICK ADD +" : "OUT OF STOCK"}
                </button>
            </div>
            <div className="offday-product-copy">
                <div className="offday-product-name-row">
                    <Link className="offday-product-name" to={productPath}>{product.name}</Link>
                    <span className="offday-product-price">{price === null ? "Price on request" : `AED ${Math.round(Number(price))}`}</span>
                </div>
                <ProductMessageRail messages={product.product_messages} />
                <p>{details}</p>
            </div>
        </article>
        {comboQuickAddOpen && comboOffer && comboPartner && (
            <div className="offday-combo-quick-add-backdrop" role="presentation" onMouseDown={() => setComboQuickAddOpen(false)}>
                <section className="offday-combo-quick-add-dialog" role="dialog" aria-modal="true" aria-labelledby={`combo-quick-add-title-${product.id}`} onMouseDown={(event) => event.stopPropagation()}>
                    <button type="button" className="offday-combo-quick-add-close" onClick={() => setComboQuickAddOpen(false)} aria-label="Close combo quick add">×</button>
                    <p className="offday-eyebrow">COMBO OFFER</p>
                    <h2 id={`combo-quick-add-title-${product.id}`}>{product.name} + {comboPartner.name}</h2>
                    <p>{comboOffer.title}{comboOffer.discount_type === "PERCENTAGE" ? ` · ${Number(comboOffer.discount_percentage)}% off the pair` : ` · Both for AED ${Number(comboOffer.combo_price).toFixed(2)}`}</p>
                    <div className="offday-combo-quick-add-partner">
                        {comboPartner.image && <img src={getImageUrl(comboPartner.image)} alt="" />}
                        <div>
                            <strong>{comboPartner.name}</strong>
                            <label>
                                <span>Choose option</span>
                                <select value={selectedComboVariant?.id || ""} onChange={(event) => { setComboVariantId(event.target.value); setComboUnitId(""); }}>
                                    {availableComboVariants.map((option, index) => <option key={option.id} value={option.id}>{option.color?.name || option.sku || `Option ${index + 1}`}</option>)}
                                </select>
                            </label>
                            {selectedComboVariant?.price_type === "multiple" && <label>
                                <span>{selectedComboUnit?.unit?.unit_type?.name || "Size"}</span>
                                <select value={selectedComboUnit?.id || ""} onChange={(event) => setComboUnitId(event.target.value)}>
                                    {availableComboUnits.map((option) => <option key={option.id} value={option.id}>{option.unit?.name || "Option"}</option>)}
                                </select>
                            </label>}
                        </div>
                    </div>
                    <button type="button" className="offday-combo-quick-add-submit" onClick={addComboToBag} disabled={comboAdding || !selectedComboVariant || (selectedComboVariant?.price_type === "multiple" && !selectedComboUnit)}>
                        {comboAdding ? "ADDING..." : "ADD BOTH TO BAG"}
                    </button>
                </section>
            </div>
        )}
        </>
    );
}

export default OffdayProductCard;
