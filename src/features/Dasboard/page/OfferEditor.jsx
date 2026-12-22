import { FiArrowLeft } from "react-icons/fi";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FiSave, FiSearch } from "react-icons/fi";
import { getErrorMessage, getResource, listResource, createResource, updateResource } from "../services/adminApi";
import { LoadingState } from "../components/AdminPrimitives";
import { variantOptionMeta } from "../utils/offerVariantLabels";
import { getImageUrl } from "../../../utils/imageUrl";
import DirhamAmount from "../../../components/DirhamAmount";
import "../styles/OfferEditor.css";

const emptyOffer = {
    offer_type: "STANDARD",
    title: "",
    description: "",
    discount_type: "PERCENTAGE",
    discount_percentage: "",
    fixed_amount: "",
    minimum_spend: "",
    start_date: "",
    end_date: "",
    is_active: true,
    product: "",
    combo_product: "",
    extra_products: [],
    combo_price: "",
    variants: [],
    variant_mode: "all",
    target_mode: "product",
    target_category: "",
    target_subcategory: "",
    image: null,
};

const rows = (payload) => Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : [];
const idOf = (value) => value?.id ?? value?.pk ?? value?.uuid ?? value;
const relationId = (value) => String(idOf(value) ?? "");
const relationIds = (value) => rows(value).map(relationId).filter(Boolean);
const dateValue = (value) => String(value || "").match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || "";

async function listAllResourceRows(resource) {
    const collected = [];
    let page = 1;
    while (page <= 1000) {
        const response = await listResource(resource, { page, page_size: 100 });
        const payload = response.data;
        const pageRows = rows(payload);
        collected.push(...pageRows);
        if (Array.isArray(payload) || !payload?.next || !pageRows.length) break;
        page += 1;
    }
    return collected;
}

function productLabel(product) {
    return product?.name || `Product #${idOf(product)}`;
}

function getProductPriceSummary(product, variants = [], variantUnits = []) {
    const productId = String(idOf(product));
    const prices = variants
        .filter((variant) => String(idOf(variant.product)) === productId)
        .flatMap((variant) => {
            if (variant.price_type === "multiple") {
                return variantUnits
                    .filter((unit) => String(idOf(unit.variant)) === String(idOf(variant)))
                    .map((unit) => Number(unit.price));
            }
            return [Number(variant.price)];
        })
        .filter((price) => Number.isFinite(price) && price > 0);

    const fallbackPrice = Number(product?.starting_price ?? product?.price ?? product?.discounted_price);
    if (!prices.length && Number.isFinite(fallbackPrice) && fallbackPrice > 0) prices.push(fallbackPrice);
    if (!prices.length) return null;

    const lowestPrice = Math.min(...prices);
    return {
        amount: lowestPrice,
        maximumAmount: Math.max(...prices),
        hasPriceRange: prices.some((price) => Math.abs(price - lowestPrice) >= 0.01),
    };
}

function variantLabel(variant, colors = []) {
    const color = typeof variant?.color === "object"
        ? variant.color?.name
        : colors.find((item) => String(idOf(item)) === String(variant?.color))?.name || variant?.color;
    return color || variant?.sku || `Variant #${idOf(variant)}`;
}

function readOffer(data = {}) {
    const products = relationIds(data.products);
    const variants = relationIds(data.variants);
    return {
        ...emptyOffer,
        ...data,
        offer_type: data.offer_type || "STANDARD",
        product: products[0] || "",
        combo_product: products[1] || "",
        extra_products: products.slice(2),
        target_mode: data.target_subcategory ? "subcategory" : data.target_category ? "category" : "product",
        target_category: data.target_category ? String(idOf(data.target_category)) : "",
        target_subcategory: data.target_subcategory ? String(idOf(data.target_subcategory)) : "",
        variants,
        variant_mode: variants.length ? "selected" : "all",
        discount_percentage: data.discount_percentage ?? "",
        fixed_amount: data.fixed_amount ?? "",
        combo_price: data.combo_price ?? "",
        minimum_spend: data.minimum_spend ?? "",
        start_date: dateValue(data.start_date),
        end_date: dateValue(data.end_date),
        image: data.image || null,
    };
}

export default function OfferEditor() {
    const { id } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [searchParams] = useSearchParams();
    const editing = Boolean(id);
    const [form, setForm] = useState(() => ({
        ...emptyOffer,
        offer_type: !id && ["COMBO", "MINIMUM_SPEND"].includes(searchParams.get("type"))
            ? searchParams.get("type")
            : "STANDARD",
        discount_type: !id && searchParams.get("type") === "COMBO" ? "FIXED" : emptyOffer.discount_type,
    }));
    const [products, setProducts] = useState([]);
    const [offers, setOffers] = useState([]);
    const [offersLoaded, setOffersLoaded] = useState(false);
    const [categories, setCategories] = useState([]);
    const [subcategories, setSubcategories] = useState([]);
    const [variants, setVariants] = useState([]);
    const [variantUnits, setVariantUnits] = useState([]);
    const [units, setUnits] = useState([]);
    const [colors, setColors] = useState([]);
    const [productSearch, setProductSearch] = useState("");
    const [comboProductSearch, setComboProductSearch] = useState("");
    const [extraProductSearch, setExtraProductSearch] = useState("");
    const [productPickerOpen, setProductPickerOpen] = useState(false);
    const [comboPickerOpen, setComboPickerOpen] = useState(false);
    const [extraPickerOpen, setExtraPickerOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const productPickerRef = useRef(null);
    const comboPickerRef = useRef(null);
    const extraPickerRef = useRef(null);

    useEffect(() => {
        let active = true;
        Promise.all([
            listAllResourceRows("products"),
            listAllResourceRows("product-variants"),
            listAllResourceRows("product-variant-units").catch(() => []),
            listAllResourceRows("units").catch(() => []),
            listAllResourceRows("colors").catch(() => []),
            listAllResourceRows("categories").catch(() => []),
            listAllResourceRows("subcategories").catch(() => []),
            listAllResourceRows("offers"),
            editing ? getResource("offers", id) : Promise.resolve({ data: null }),
        ]).then(([productResponse, variantResponse, variantUnitResponse, unitResponse, colorResponse, categoryResponse, subcategoryResponse, offerRows, offerResponse]) => {
            if (!active) return;
            setProducts(productResponse);
            setVariants(variantResponse);
            setVariantUnits(variantUnitResponse);
            setUnits(unitResponse);
            setColors(colorResponse);
            setCategories(categoryResponse);
            setSubcategories(subcategoryResponse);
            setOffers(offerRows);
            setOffersLoaded(true);
            if (offerResponse.data) {
                const nextForm = readOffer(offerResponse.data);
                setForm(nextForm);
                const selectedProduct = productResponse.find((product) => String(idOf(product)) === String(nextForm.product));
                const selectedComboProduct = productResponse.find((product) => String(idOf(product)) === String(nextForm.combo_product));
                setProductSearch(selectedProduct ? productLabel(selectedProduct) : "");
                setComboProductSearch(selectedComboProduct ? productLabel(selectedComboProduct) : "");
            }
        }).catch((requestError) => {
            if (active) setError(getErrorMessage(requestError, "Could not load offer options."));
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, [editing, id]);

    useEffect(() => {
        const closePicker = (event) => {
            if (!productPickerRef.current?.contains(event.target)) setProductPickerOpen(false);
            if (!comboPickerRef.current?.contains(event.target)) setComboPickerOpen(false);
            if (!extraPickerRef.current?.contains(event.target)) setExtraPickerOpen(false);
        };
        document.addEventListener("mousedown", closePicker);
        return () => document.removeEventListener("mousedown", closePicker);
    }, []);

    const productVariants = useMemo(
        () => variants.filter((variant) => String(idOf(variant.product)) === String(form.product)),
        [variants, form.product],
    );

    const reservedComboProductIds = useMemo(() => {
        if (form.offer_type !== "COMBO" || !form.is_active) return new Set();
        const reserved = new Set();
        offers.forEach((offer) => {
            if (offer.offer_type !== "COMBO" || !offer.is_active || (editing && String(idOf(offer)) === String(id))) return;
            const start = dateValue(offer.start_date);
            const end = dateValue(offer.end_date);
            if (form.start_date && end && end < form.start_date) return;
            if (form.end_date && start && start > form.end_date) return;
            relationIds(offer.products).forEach((productId) => reserved.add(productId));
        });
        return reserved;
    }, [offers, editing, id, form.offer_type, form.is_active, form.start_date, form.end_date]);

    const filteredProducts = useMemo(() => {
        const query = productSearch.trim().toLowerCase();
        return products
            .filter((product) => form.offer_type !== "COMBO" || !reservedComboProductIds.has(String(idOf(product))))
            .filter((product) => String(idOf(product)) !== String(form.combo_product) || String(idOf(product)) === String(form.product))
            .filter((product) => !query || `${productLabel(product)} ${idOf(product)}`.toLowerCase().includes(query))
            .slice(0, 12);
    }, [products, productSearch, form.offer_type, form.product, form.combo_product, reservedComboProductIds]);

    const filteredComboProducts = useMemo(() => {
        const query = comboProductSearch.trim().toLowerCase();
        return products
            .filter((product) => !reservedComboProductIds.has(String(idOf(product))))
            .filter((product) => String(idOf(product)) !== String(form.product) || String(idOf(product)) === String(form.combo_product))
            .filter((product) => !query || `${productLabel(product)} ${idOf(product)}`.toLowerCase().includes(query))
            .slice(0, 12);
    }, [products, comboProductSearch, form.product, form.combo_product, reservedComboProductIds]);

    const filteredExtraProducts = useMemo(() => {
        const query = extraProductSearch.trim().toLowerCase();
        const selected = new Set([form.product, form.combo_product, ...form.extra_products].map(String));
        return products.filter((product) => !selected.has(String(idOf(product))) && !reservedComboProductIds.has(String(idOf(product))))
            .filter((product) => !query || `${productLabel(product)} ${idOf(product)}`.toLowerCase().includes(query))
            .slice(0, 12);
    }, [products, extraProductSearch, form.product, form.combo_product, form.extra_products, reservedComboProductIds]);

    const update = (name, value) => setForm((current) => ({ ...current, [name]: value }));
    const selectProduct = (product) => {
        const productId = String(idOf(product));
        setForm((current) => ({
            ...current,
            product: productId,
            combo_product: current.combo_product === productId ? "" : current.combo_product,
            extra_products: current.extra_products.filter((id) => String(id) !== productId),
            variants: [],
            variant_mode: "all",
        }));
        setProductSearch(productLabel(product));
        if (String(form.combo_product) === productId) setComboProductSearch("");
        setProductPickerOpen(false);
    };
    const selectComboProduct = (product) => {
        setForm((current) => ({ ...current, combo_product: String(idOf(product)), extra_products: current.extra_products.filter((id) => String(id) !== String(idOf(product))) }));
        setComboProductSearch(productLabel(product));
        setComboPickerOpen(false);
    };
    const selectExtraProduct = (product) => {
        setForm((current) => ({ ...current, extra_products: [...current.extra_products, String(idOf(product))] }));
        setExtraProductSearch("");
        setExtraPickerOpen(false);
    };
    const toggleVariant = (variantId) => setForm((current) => {
        const idValue = String(variantId);
        const selected = current.variants.map(String);
        const next = selected.includes(idValue)
            ? selected.filter((value) => value !== idValue)
            : [...selected, idValue];
        return { ...current, variants: next };
    });

    const validate = () => {
        if (!form.title.trim()) return "Offer title is required.";
        if (!form.description.trim()) return "Offer description is required.";
        if (form.offer_type === "COMBO" && !form.product) return "Select the first product for this combo offer.";
        if (form.offer_type === "STANDARD" && form.target_mode === "product" && !form.product) return "Select a product for this offer.";
        if (form.offer_type === "STANDARD" && form.target_mode === "category" && !form.target_category) return "Select a category for this offer.";
        if (form.offer_type === "STANDARD" && form.target_mode === "subcategory" && !form.target_subcategory) return "Select a subcategory for this offer.";
        if (form.offer_type === "COMBO") {
            if (!offersLoaded) return "Could not check existing combo offers. Refresh and try again.";
            if (!form.combo_product) return "Select the second product for this combo offer.";
            const selectedIds = [form.product, form.combo_product, ...form.extra_products].map(String);
            if (new Set(selectedIds).size !== selectedIds.length) return "Choose different products for a combo offer.";
            if (selectedIds.some((productId) => reservedComboProductIds.has(productId))) return "A selected product is already in another active combo offer for these dates.";
            if (form.discount_type === "PERCENTAGE" && (Number(form.discount_percentage) <= 0 || Number(form.discount_percentage) > 100)) return "Enter a bundle discount between 0 and 100%.";
            if (form.discount_type === "FIXED" && Number(form.combo_price) <= 0) return "Enter a combo price greater than 0.";
        }
        if (form.offer_type === "MINIMUM_SPEND" && Number(form.minimum_spend) <= 0) return "Enter a minimum cart spend greater than 0.";
        if (!form.start_date || !form.end_date) return "Start date and expiry date are required.";
        if (form.end_date < form.start_date) return "Expiry date must be on or after the start date.";
        if (form.offer_type !== "COMBO" && form.discount_type === "PERCENTAGE" && (Number(form.discount_percentage) <= 0 || Number(form.discount_percentage) > 100)) return "Enter a percentage between 0 and 100.";
        if (form.offer_type !== "COMBO" && form.discount_type === "FIXED" && Number(form.fixed_amount) <= 0) return "Enter a fixed amount greater than 0.";
        if (form.offer_type === "STANDARD" && form.target_mode === "product" && form.variant_mode === "selected" && productVariants.length > 1 && !form.variants.length) return "Select at least one variant or choose All variants.";
        if (form.offer_type === "COMBO" && !(form.image instanceof File) && !form.image) return "Add an image for the combo banner.";
        return "";
    };

    const save = async (event) => {
        event.preventDefault();
        const validation = validate();
        if (validation) {
            setError(validation);
            return;
        }
        if (!window.confirm(editing ? "Save changes to this offer?" : "Create this offer?")) return;
        setSaving(true);
        setError("");
        const data = {
            offer_type: form.offer_type,
            title: form.title.trim(),
            description: form.description.trim(),
            combo_price: form.offer_type === "COMBO" && form.discount_type === "FIXED" ? Number(form.combo_price) : null,
            minimum_spend: form.offer_type === "MINIMUM_SPEND" ? Number(form.minimum_spend) : null,
            discount_type: form.discount_type,
            discount_percentage: form.discount_type === "PERCENTAGE" ? Number(form.discount_percentage) : null,
            fixed_amount: form.offer_type !== "COMBO" && form.discount_type === "FIXED" ? Number(form.fixed_amount) : null,
            start_date: form.start_date,
            end_date: form.end_date,
            is_active: Boolean(form.is_active),
            products: form.offer_type === "MINIMUM_SPEND"
                ? []
                : form.offer_type === "COMBO"
                    ? [form.product, form.combo_product, ...form.extra_products].map(Number)
                    : form.target_mode === "product" ? [Number(form.product)] : [],
            target_category: form.offer_type === "STANDARD" && form.target_mode === "category" ? Number(form.target_category) : null,
            target_subcategory: form.offer_type === "STANDARD" && form.target_mode === "subcategory" ? Number(form.target_subcategory) : null,
            variants: form.offer_type === "STANDARD" && form.target_mode === "product" && form.variant_mode === "selected" && productVariants.length > 1 ? form.variants.map(Number) : [],
        };
        try {
            let payload = data;
            if (form.image instanceof File) {
                payload = new FormData();
                Object.entries(data).forEach(([key, value]) => payload.append(key, Array.isArray(value) ? JSON.stringify(value) : value === null ? "" : String(value)));
                payload.append("image", form.image);
            }
            if (editing) await updateResource("offers", id, payload);
            else await createResource("offers", payload);
            await queryClient.invalidateQueries({ queryKey: ["active-combo-offers"] });
            toast.success(`Offer ${editing ? "updated" : "created"} successfully`);
            navigate("/admin-dashboard/offers", { replace: true });
        } catch (requestError) {
            setError(getErrorMessage(requestError, "Could not save offer."));
            toast.error(getErrorMessage(requestError, "Could not save offer."));
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <div className="admin-page"><LoadingState label="Loading offer editor..." /></div>;
    return <div className="admin-page offer-editor-page">
        <button type="button" className="admin-back-link" onClick={() => navigate("/admin-dashboard/offers")}><FiArrowLeft aria-hidden="true" /> Back to Offers</button>
        <div className="admin-page-header"><div><p className="admin-eyebrow">OFFER MANAGEMENT</p><h2>{editing ? "Edit Offer" : "Create Offer"}</h2><p>Create a product discount, a combo bundle, or a minimum-spend cart offer.</p></div></div>
        <form className="admin-panel admin-form offer-editor-form" onSubmit={save}>
            <div className="admin-form-grid">
                <label className="admin-form-field"><span>Offer type *</span><select value={form.offer_type} onChange={(event) => { const offerType = event.target.value; setForm((current) => ({ ...current, offer_type: offerType, discount_type: offerType === "COMBO" && current.offer_type !== "COMBO" ? "FIXED" : current.offer_type === "COMBO" && offerType !== "COMBO" && current.discount_type === "FIXED" ? "PERCENTAGE" : current.discount_type })); }}><option value="STANDARD">Standard offer</option><option value="COMBO">Combo offer</option><option value="MINIMUM_SPEND">Minimum spend offer</option></select></label>
                <label className="admin-form-field"><span>Offer title *</span><input value={form.title} onChange={(event) => update("title", event.target.value)} /></label>
                {form.offer_type === "COMBO" && <label className="admin-form-field"><span>Combo banner image *</span><input type="file" accept="image/*" required={!editing && !(form.image instanceof File)} onChange={(event) => update("image", event.target.files?.[0] || null)} />{typeof form.image === "string" && form.image && <img className="offer-combo-image-preview" src={getImageUrl(form.image)} alt="Current combo offer banner" />}{form.image instanceof File && <p className="offer-field-help">Selected: {form.image.name}</p>}</label>}
                <label className="admin-form-field admin-form-field-wide"><span>Description *</span><textarea rows="4" value={form.description} onChange={(event) => update("description", event.target.value)} /></label>
                {form.offer_type === "COMBO" ? <>
                    <label className="admin-form-field"><span>Combo pricing *</span><select value={form.discount_type} onChange={(event) => setForm((current) => ({ ...current, discount_type: event.target.value, combo_price: event.target.value === "PERCENTAGE" ? "" : current.combo_price, discount_percentage: event.target.value === "FIXED" ? "" : current.discount_percentage }))}><option value="FIXED">Fixed combo price</option><option value="PERCENTAGE">Percentage discount</option></select></label>
                    {form.discount_type === "PERCENTAGE"
                        ? <label className="admin-form-field"><span>Bundle discount (%) *</span><input type="number" min="0.01" max="100" step="0.01" value={form.discount_percentage} onChange={(event) => update("discount_percentage", event.target.value)} /></label>
                        : <label className="admin-form-field"><span>Price for complete bundle (AED) *</span><input type="number" min="0.01" step="0.01" value={form.combo_price} onChange={(event) => update("combo_price", event.target.value)} /></label>}
                </> : <>{form.offer_type === "MINIMUM_SPEND" && <label className="admin-form-field"><span>Minimum cart spend (AED) *</span><input type="number" min="0.01" step="0.01" value={form.minimum_spend} onChange={(event) => update("minimum_spend", event.target.value)} placeholder="5000" /></label>}<label className="admin-form-field"><span>Discount type *</span><select value={form.discount_type} onChange={(event) => update("discount_type", event.target.value)}><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed amount</option></select></label>{form.discount_type === "PERCENTAGE" ? <label className="admin-form-field"><span>Discount percentage (%) *</span><input type="number" min="0.01" max="100" step="0.01" value={form.discount_percentage} onChange={(event) => update("discount_percentage", event.target.value)} /></label> : <label className="admin-form-field"><span>Fixed amount (AED) *</span><input type="number" min="0.01" step="0.01" value={form.fixed_amount} onChange={(event) => update("fixed_amount", event.target.value)} placeholder="100" /></label>}</>}
                <label className="admin-form-field"><span>Start date *</span><input type="date" value={form.start_date} onChange={(event) => update("start_date", event.target.value)} /></label>
                <label className="admin-form-field"><span>Expiry date *</span><input type="date" value={form.end_date} onChange={(event) => update("end_date", event.target.value)} /></label>
            </div>
            {form.offer_type !== "MINIMUM_SPEND" && <section className="offer-target-section"><div className="offer-target-heading"><div><h3>{form.offer_type === "COMBO" ? "Combo products" : "Offer target"}</h3><p>{form.offer_type === "COMBO" ? "Choose two required products, then add any number of optional products. Products in another active combo for these dates are unavailable." : "Target one product, an entire category, or a subcategory."}</p></div></div>
                {form.offer_type === "STANDARD" && <label className="admin-form-field"><span>Apply offer to *</span><select value={form.target_mode} onChange={(event) => setForm((current) => ({ ...current, target_mode: event.target.value, product: "", target_category: "", target_subcategory: "", variants: [], variant_mode: "all" }))}><option value="product">Selected product</option><option value="category">Category</option><option value="subcategory">Subcategory</option></select></label>}
                {form.offer_type === "STANDARD" && form.target_mode === "category" && <label className="admin-form-field"><span>Category *</span><select value={form.target_category} onChange={(event) => update("target_category", event.target.value)}><option value="">Select category</option>{categories.map((category) => <option key={idOf(category)} value={idOf(category)}>{category.name}</option>)}</select></label>}
                {form.offer_type === "STANDARD" && form.target_mode === "subcategory" && <label className="admin-form-field"><span>Subcategory *</span><select value={form.target_subcategory} onChange={(event) => update("target_subcategory", event.target.value)}><option value="">Select subcategory</option>{subcategories.map((subcategory) => { const category = categories.find((item) => String(idOf(item)) === String(idOf(subcategory.category))); return <option key={idOf(subcategory)} value={idOf(subcategory)}>{category ? `${category.name} / ` : ""}{subcategory.name}</option>; })}</select></label>}
                {(form.offer_type === "COMBO" || (form.offer_type === "STANDARD" && form.target_mode === "product")) && <div className={`admin-form-field offer-product-picker${productPickerOpen ? " is-open" : ""}`} ref={productPickerRef}>
                    <span>{form.offer_type === "COMBO" ? "First product *" : "Product *"}</span>
                    <div className="offer-product-search-wrap">
                        <FiSearch aria-hidden="true" />
                        <input
                            type="search"
                            value={productSearch}
                            onFocus={() => setProductPickerOpen(true)}
                            onChange={(event) => { setProductSearch(event.target.value); setProductPickerOpen(true); }}
                            placeholder="Search products or choose from the dropdown"
                            aria-label="Search products"
                            aria-expanded={productPickerOpen}
                            aria-autocomplete="list"
                        />
                        {productPickerOpen && <div className="offer-product-suggestions" role="listbox" aria-label="Product suggestions">
                            {filteredProducts.length ? filteredProducts.map((product) => {
                                const price = getProductPriceSummary(product, variants, variantUnits);
                                return <button type="button" className="offer-product-suggestion" role="option" key={idOf(product)} onClick={() => selectProduct(product)}>
                                    <span>{productLabel(product)}</span>
                                    <strong className="offer-product-suggestion-price">{price ? <>{price.hasPriceRange ? <><DirhamAmount value={price.amount} />–<DirhamAmount value={price.maximumAmount} /></> : <DirhamAmount value={price.amount} />}</> : "Price unavailable"}</strong>
                                    <small>Product #{idOf(product)}</small>
                                </button>;
                            }) : <p className="offer-product-empty">No matching products found.</p>}
                        </div>}
                    </div>
                    <small className="offer-field-help">Search by product name, then select a suggestion.</small>
                </div>}
                {form.offer_type === "COMBO" && <div className={`admin-form-field offer-product-picker${comboPickerOpen ? " is-open" : ""}`} ref={comboPickerRef}>
                    <span>Second product *</span>
                    <div className="offer-product-search-wrap">
                        <FiSearch aria-hidden="true" />
                        <input
                            type="search"
                            value={comboProductSearch}
                            onFocus={() => setComboPickerOpen(true)}
                            onChange={(event) => { setComboProductSearch(event.target.value); setComboPickerOpen(true); }}
                            placeholder="Search for the second product"
                            aria-label="Search second combo product"
                            aria-expanded={comboPickerOpen}
                            aria-autocomplete="list"
                        />
                        {comboPickerOpen && <div className="offer-product-suggestions" role="listbox" aria-label="Second product suggestions">
                            {filteredComboProducts.length ? filteredComboProducts.map((product) => {
                                const price = getProductPriceSummary(product, variants, variantUnits);
                                return <button type="button" className="offer-product-suggestion" role="option" key={idOf(product)} onClick={() => selectComboProduct(product)}>
                                    <span>{productLabel(product)}</span>
                                    <strong className="offer-product-suggestion-price">{price ? <>{price.hasPriceRange ? <><DirhamAmount value={price.amount} />–<DirhamAmount value={price.maximumAmount} /></> : <DirhamAmount value={price.amount} />}</> : "Price unavailable"}</strong>
                                    <small>Product #{idOf(product)}</small>
                                </button>;
                            }) : <p className="offer-product-empty">No matching products found.</p>}
                        </div>}
                    </div>
                    <small className="offer-field-help">At least these two products are required for the bundle.</small>
                </div>}
                {form.offer_type === "COMBO" && <div className={`admin-form-field offer-product-picker${extraPickerOpen ? " is-open" : ""}`} ref={extraPickerRef}>
                    <span>Additional bundle products (optional)</span>
                    <div className="offer-product-search-wrap">
                        <FiSearch aria-hidden="true" />
                        <input type="search" value={extraProductSearch} onFocus={() => setExtraPickerOpen(true)} onChange={(event) => { setExtraProductSearch(event.target.value); setExtraPickerOpen(true); }} placeholder="Search and add another product" aria-label="Search additional combo products" aria-expanded={extraPickerOpen} aria-autocomplete="list" />
                        {extraPickerOpen && <div className="offer-product-suggestions" role="listbox" aria-label="Additional product suggestions">
                            {filteredExtraProducts.length ? filteredExtraProducts.map((product) => {
                                const price = getProductPriceSummary(product, variants, variantUnits);
                                return <button type="button" className="offer-product-suggestion" role="option" key={idOf(product)} onClick={() => selectExtraProduct(product)}><span>{productLabel(product)}</span><strong className="offer-product-suggestion-price">{price ? <DirhamAmount value={price.amount} /> : "Price unavailable"}</strong></button>;
                            }) : <p className="offer-product-empty">No matching products found.</p>}
                        </div>}
                    </div>
                    {form.extra_products.map((id) => {
                        const product = products.find((item) => String(idOf(item)) === String(id));
                        return <div key={id} className="offer-extra-product"><span>{product ? productLabel(product) : `Product #${id}`}</span><button type="button" onClick={() => setForm((current) => ({ ...current, extra_products: current.extra_products.filter((value) => String(value) !== String(id)) }))}>Remove</button></div>;
                    })}
                    <small className="offer-field-help">Each added product becomes part of every bundle.</small>
                </div>}
                {form.offer_type === "STANDARD" && form.target_mode === "product" && form.product && productVariants.length > 1 && <fieldset className="offer-variant-choice"><legend>Variants</legend><label><input type="radio" name="variant_mode" checked={form.variant_mode === "all"} onChange={() => update("variant_mode", "all")} /> All variants</label><label><input type="radio" name="variant_mode" checked={form.variant_mode === "selected"} onChange={() => update("variant_mode", "selected")} /> Select specific variants</label></fieldset>}
                {form.offer_type === "STANDARD" && form.target_mode === "product" && form.product && productVariants.length === 1 && <p className="offer-single-variant-note">This product has one sellable variant ({productVariants[0].price_type === "multiple" ? "multiple-price units" : "single price"}). The product selection will apply the offer to it.</p>}
                {form.offer_type === "STANDARD" && form.target_mode === "product" && form.product && form.variant_mode === "selected" && productVariants.length > 1 && <div className="offer-variant-list">{productVariants.map((variant, index) => <label className="offer-variant-option" key={idOf(variant)}><input type="checkbox" checked={form.variants.map(String).includes(String(idOf(variant)))} onChange={() => toggleVariant(idOf(variant))} /><span>Variant {index + 1}{variantLabel(variant, colors) ? ` · ${variantLabel(variant, colors)}` : ""}</span><small>{variantOptionMeta(variant, variantUnits, units)}</small></label>)}</div>}
            </section>}
            {form.offer_type === "MINIMUM_SPEND" && <section className="offer-target-section"><div className="offer-target-heading"><div><h3>Whole cart eligibility</h3><p>Each eligible spend offer applies once, and discounts from multiple active offers add together. Shipping is not counted toward the minimum.</p></div></div></section>}
            <label className="admin-form-field offer-active-toggle"><span>Active</span><input type="checkbox" checked={Boolean(form.is_active)} onChange={(event) => update("is_active", event.target.checked)} /></label>
            {error && <p className="admin-form-error">{error}</p>}
            <div className="admin-modal-actions"><button type="button" className="admin-button secondary" onClick={() => navigate("/admin-dashboard/offers")}>Cancel</button><button className="admin-button primary" disabled={saving}><FiSave /> {saving ? "Saving..." : "Save Offer"}</button></div>
        </form>
    </div>;
}
