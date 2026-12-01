const GUEST_CART_KEY = "offday-guest-cart-v1";
const GUEST_CART_ID_PREFIX = "guest-cart:";

function roundMoney(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) / 100 : 0;
}

export function isGuestCartId(id) {
    return String(id ?? "").startsWith(GUEST_CART_ID_PREFIX);
}

export function getGuestCartItems() {
    if (typeof window === "undefined") return [];
    try {
        const items = JSON.parse(window.localStorage.getItem(GUEST_CART_KEY) || "[]");
        return Array.isArray(items) ? items : [];
    } catch {
        return [];
    }
}

function saveGuestCartItems(items) {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent("offday:cart-updated"));
}

export function removeGuestCartItem(id) {
    saveGuestCartItems(getGuestCartItems().filter((item) => String(item.id) !== String(id)));
}

export function updateGuestCartQuantity(id, quantity) {
    const nextQuantity = Math.max(1, Math.floor(Number(quantity) || 1));
    const items = getGuestCartItems().map((item) => {
        if (String(item.id) !== String(id)) return item;
        const cappedQuantity = item.stock == null
            ? nextQuantity
            : Math.min(nextQuantity, Number(item.stock));
        const safeQuantity = Math.max(1, cappedQuantity);
        return { ...item, quantity: safeQuantity, total_price: roundMoney(item.discounted_price * safeQuantity) };
    });
    saveGuestCartItems(items);
}

export function addGuestCartItem(payload, snapshot = {}) {
    const variantId = payload?.variant;
    if (!variantId) throw new Error("Choose a product option before adding it to your bag.");

    const product = snapshot.product || {};
    const variant = snapshot.variant || {};
    const unit = snapshot.unit || null;
    const currentPrice = Number(
        snapshot.currentPrice
        ?? unit?.discounted_price
        ?? variant?.discounted_price
        ?? product?.discounted_price
        ?? unit?.price
        ?? variant?.price
        ?? product?.current_price
        ?? product?.starting_price
        ?? product?.price
        ?? 0
    );
    const originalPrice = Number(snapshot.originalPrice ?? unit?.price ?? variant?.price ?? product?.price ?? currentPrice);
    const stockValue = snapshot.stock ?? unit?.stock ?? variant?.stock ?? product?.stock ?? null;
    const stock = stockValue === null || stockValue === undefined || stockValue === "" ? null : Number(stockValue);
    const variantSize = payload.variant_size ?? null;
    const id = `${GUEST_CART_ID_PREFIX}${variantId}:${variantSize ?? "none"}`;
    const items = getGuestCartItems();
    const existing = items.find((item) => String(item.id) === id);
    const requestedQuantity = Math.max(1, Math.floor(Number(payload.quantity) || 1));
    const nextQuantity = (existing?.quantity || 0) + requestedQuantity;

    if (stock !== null && Number.isFinite(stock) && nextQuantity > stock) {
        throw new Error(`Only ${stock} item${stock === 1 ? "" : "s"} available in stock.`);
    }

    const item = {
        id,
        product: snapshot.productId ?? product.id ?? null,
        variant: variantId,
        variant_size: variantSize,
        product_name: snapshot.name ?? product.name ?? "Product",
        product_image: snapshot.image ?? product.product_image ?? product.image ?? unit?.image ?? variant?.images?.find((image) => image.is_primary)?.image ?? variant?.images?.[0]?.image ?? "",
        color: snapshot.color ?? variant.color?.name ?? "",
        size: snapshot.size ?? unit?.unit?.name ?? unit?.size?.name ?? "",
        unit_type: snapshot.unitType ?? unit?.unit?.unit_type?.name ?? unit?.size?.unit_type?.name ?? "",
        original_price: roundMoney(originalPrice),
        discounted_price: roundMoney(currentPrice),
        discount_amount: roundMoney(Math.max(0, originalPrice - currentPrice)),
        total_price: roundMoney(currentPrice * nextQuantity),
        coupon_code: "",
        coupon_status: "",
        quantity: nextQuantity,
        stock: Number.isFinite(stock) ? stock : null,
        shipping_fee: roundMoney(snapshot.shippingFee ?? product.shipping_fee ?? 0),
    };

    saveGuestCartItems(existing
        ? items.map((itemRow) => String(itemRow.id) === id ? item : itemRow)
        : [...items, item]);
    return item;
}

function minimumSpendOfferSummary(subtotal, offers = []) {
    const availableOffers = (Array.isArray(offers) ? offers : [])
        .filter((offer) => String(offer?.offer_type || "").toUpperCase() === "MINIMUM_SPEND")
        .map((offer) => ({
            ...offer,
            threshold: Number(offer.minimum_spend || 0),
            discountType: String(offer.discount_type || "PERCENTAGE").toUpperCase(),
            discountValue: Number(offer.discount_value ?? (offer.discount_type === "FIXED" ? offer.fixed_amount : offer.discount_percentage) ?? 0),
        }))
        .filter((offer) => offer.threshold > 0 && offer.discountValue > 0);

    if (!availableOffers.length) return null;

    const calculateDiscount = (offer) => roundMoney(Math.min(
        subtotal,
        offer.discountType === "FIXED"
            ? offer.discountValue
            : subtotal * offer.discountValue / 100,
    ));
    const qualifiedOffers = availableOffers.filter((offer) => subtotal >= offer.threshold);
    const selectedOffer = qualifiedOffers.length
        ? qualifiedOffers.sort((left, right) => calculateDiscount(right) - calculateDiscount(left) || right.threshold - left.threshold)[0]
        : availableOffers.sort((left, right) => left.threshold - right.threshold || calculateDiscount(right) - calculateDiscount(left))[0];
    const qualified = subtotal >= selectedOffer.threshold;
    const discountAmount = qualified ? calculateDiscount(selectedOffer) : 0;

    return {
        id: selectedOffer.id,
        title: selectedOffer.title || "Minimum spend offer",
        minimum_spend: roundMoney(selectedOffer.threshold),
        discount_type: selectedOffer.discountType,
        discount_value: selectedOffer.discountValue,
        qualified,
        remaining_amount: roundMoney(Math.max(0, selectedOffer.threshold - subtotal)),
        discount_amount: discountAmount,
    };
}

export function getGuestCartSummary(minimumSpendOffers = []) {
    const items = getGuestCartItems().map((item) => ({
        ...item,
        total_price: roundMoney(Number(item.discounted_price || 0) * Number(item.quantity || 1)),
    }));
    const subtotal = roundMoney(items.reduce((total, item) => total + item.total_price, 0));
    const shipping = roundMoney(items.reduce((total, item) => total + Number(item.shipping_fee || 0), 0));
    const minimumSpendOffer = minimumSpendOfferSummary(subtotal, minimumSpendOffers);
    const minimumSpendDiscount = Number(minimumSpendOffer?.discount_amount || 0);

    return {
        items,
        subtotal,
        shipping,
        minimum_spend_discount: minimumSpendDiscount,
        minimum_spend_offer: minimumSpendOffer,
        total: roundMoney(Math.max(0, subtotal - minimumSpendDiscount) + shipping),
        total_items: items.reduce((total, item) => total + Number(item.quantity || 1), 0),
    };
}
