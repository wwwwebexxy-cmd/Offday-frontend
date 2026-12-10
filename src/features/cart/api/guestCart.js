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

export function updateGuestComboCartQuantity(lineIds, delta) {
    const ids = new Set(lineIds.map(String));
    const items = getGuestCartItems();
    if (ids.size !== 2 || items.filter((item) => ids.has(String(item.id))).length !== 2 || !Number.isInteger(delta) || delta === 0) {
        throw new Error("Combo cart items are no longer available.");
    }
    const updated = items.map((item) => {
        if (!ids.has(String(item.id))) return item;
        const quantity = Number(item.quantity) + delta;
        if (quantity < 0) throw new Error("Combo quantity cannot be negative.");
        if (item.stock != null && quantity > Number(item.stock)) {
            throw new Error(`Only ${item.stock} items available for ${item.product_name}.`);
        }
        return { ...item, quantity, total_price: roundMoney(item.discounted_price * quantity) };
    }).filter((item) => item.quantity > 0);
    saveGuestCartItems(updated);
}

export function addGuestCartItems(entries = []) {
    if (!Array.isArray(entries) || !entries.length) return [];

    let nextItems = getGuestCartItems();
    const addedItems = [];
    for (const entry of entries) {
        const payload = entry?.payload || {};
        const snapshot = entry?.snapshot || {};
        const variantId = payload.variant;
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
        const existingIndex = nextItems.findIndex((item) => String(item.id) === id);
        const existing = existingIndex >= 0 ? nextItems[existingIndex] : null;
        const requestedQuantity = Math.max(1, Math.floor(Number(payload.quantity) || 1));
        const nextQuantity = (existing?.quantity || 0) + requestedQuantity;

        if (stock !== null && Number.isFinite(stock) && nextQuantity > stock) {
            throw new Error(`Only ${stock} item${stock === 1 ? "" : "s"} available in stock.`);
        }

        const productId = snapshot.productId ?? product.id ?? null;
        const suppliedOffer = snapshot.comboOffer;
        const comboOffer = suppliedOffer
            ? {
                id: suppliedOffer.id,
                title: suppliedOffer.title,
                discount_type: suppliedOffer.discount_type,
                combo_price: suppliedOffer.combo_price,
                discount_percentage: suppliedOffer.discount_percentage,
                product_ids: snapshot.comboProductIds || [productId, suppliedOffer.other_product?.id].filter(Boolean),
            }
            : existing?.combo_offer || null;
        const item = {
            id,
            product: productId,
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
            combo_offer: comboOffer,
            quantity: nextQuantity,
            stock: Number.isFinite(stock) ? stock : null,
            shipping_fee: roundMoney(snapshot.shippingFee ?? product.shipping_fee ?? 0),
        };

        if (existingIndex >= 0) nextItems = nextItems.map((row, index) => index === existingIndex ? item : row);
        else nextItems = [...nextItems, item];
        addedItems.push(item);
    }

    saveGuestCartItems(nextItems);
    return addedItems;
}

export function addGuestCartItem(payload, snapshot = {}) {
    return addGuestCartItems([{ payload, snapshot }])[0];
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

function comboSaving(offer, pairPrice) {
    if (String(offer?.discount_type || "").toUpperCase() === "PERCENTAGE") {
        return roundMoney(pairPrice * Number(offer.discount_percentage || 0) / 100);
    }
    return roundMoney(Math.max(0, pairPrice - Number(offer?.combo_price || 0)));
}

function applyGuestComboOffers(items) {
    const lineTotals = new Map(items.map((item) => [String(item.id), roundMoney(item.discounted_price * item.quantity)]));
    const lineSavings = new Map(items.map((item) => [String(item.id), 0]));
    const lineTitles = new Map(items.map((item) => [String(item.id), []]));
    const lineDetails = new Map(items.map((item) => [String(item.id), []]));
    const quantitiesLeft = new Map(items.map((item) => [String(item.id), Number(item.quantity || 1)]));
    const rowsByProduct = new Map();
    const quantityByProduct = new Map();
    const offersById = new Map();

    for (const item of items) {
        const productId = String(item.product ?? "");
        if (!productId) continue;
        rowsByProduct.set(productId, [...(rowsByProduct.get(productId) || []), item]);
        quantityByProduct.set(productId, (quantityByProduct.get(productId) || 0) + Number(item.quantity || 1));
        if (item.combo_offer?.id) offersById.set(String(item.combo_offer.id), item.combo_offer);
    }
    for (const rows of rowsByProduct.values()) {
        rows.sort((left, right) => Number(right.discounted_price || 0) - Number(left.discounted_price || 0));
    }

    const candidates = [];
    for (const offer of offersById.values()) {
        const productIds = [...new Set((offer.product_ids || []).map(String))];
        if (productIds.length !== 2 || !productIds.every((id) => rowsByProduct.has(id))) continue;
        const leftRows = rowsByProduct.get(productIds[0]);
        const rightRows = rowsByProduct.get(productIds[1]);
        const pairPrice = Math.max(...leftRows.map((item) => Number(item.discounted_price || 0)))
            + Math.max(...rightRows.map((item) => Number(item.discounted_price || 0)));
        const possibleSavings = comboSaving(offer, pairPrice)
            * Math.min(quantityByProduct.get(productIds[0]), quantityByProduct.get(productIds[1]));
        candidates.push({ offer, productIds, possibleSavings });
    }
    candidates.sort((left, right) => right.possibleSavings - left.possibleSavings || Number(right.offer.id) - Number(left.offer.id));

    const usedPairs = new Set();
    const appliedOffers = [];
    for (const { offer, productIds } of candidates) {
        const pairKey = [...productIds].sort().join(":");
        if (usedPairs.has(pairKey)) continue;
        usedPairs.add(pairKey);
        const leftRows = rowsByProduct.get(productIds[0]);
        const rightRows = rowsByProduct.get(productIds[1]);
        let leftIndex = 0;
        let rightIndex = 0;
        let offerSavings = 0;

        while (leftIndex < leftRows.length && rightIndex < rightRows.length) {
            const leftItem = leftRows[leftIndex];
            const rightItem = rightRows[rightIndex];
            const leftId = String(leftItem.id);
            const rightId = String(rightItem.id);
            const leftRemaining = quantitiesLeft.get(leftId) || 0;
            const rightRemaining = quantitiesLeft.get(rightId) || 0;
            if (!leftRemaining) { leftIndex += 1; continue; }
            if (!rightRemaining) { rightIndex += 1; continue; }

            const leftPrice = Number(leftItem.discounted_price || 0);
            const rightPrice = Number(rightItem.discounted_price || 0);
            const pairPrice = leftPrice + rightPrice;
            const savingPerPair = comboSaving(offer, pairPrice);
            if (pairPrice <= 0 || savingPerPair <= 0) break;

            const matchedQuantity = Math.min(leftRemaining, rightRemaining);
            const leftSavingPerUnit = roundMoney(savingPerPair * leftPrice / pairPrice);
            const rightSavingPerUnit = roundMoney(savingPerPair - leftSavingPerUnit);
            const leftSaving = roundMoney(leftSavingPerUnit * matchedQuantity);
            const rightSaving = roundMoney(rightSavingPerUnit * matchedQuantity);
            lineTotals.set(leftId, roundMoney(lineTotals.get(leftId) - leftSaving));
            lineTotals.set(rightId, roundMoney(lineTotals.get(rightId) - rightSaving));
            lineSavings.set(leftId, roundMoney(lineSavings.get(leftId) + leftSaving));
            lineSavings.set(rightId, roundMoney(lineSavings.get(rightId) + rightSaving));
            quantitiesLeft.set(leftId, leftRemaining - matchedQuantity);
            quantitiesLeft.set(rightId, rightRemaining - matchedQuantity);
            offerSavings = roundMoney(offerSavings + leftSaving + rightSaving);

            const detail = {
                id: offer.id,
                title: offer.title || "Combo offer",
                discount_type: offer.discount_type,
                combo_price: offer.combo_price ?? null,
                discount_percentage: offer.discount_percentage ?? null,
                pair_total: roundMoney(pairPrice - savingPerPair),
                quantity: matchedQuantity,
                line_ids: [leftId, rightId],
                line_totals: [
                    {
                        id: leftId,
                        total_price: roundMoney(leftPrice * matchedQuantity - leftSaving),
                    },
                    {
                        id: rightId,
                        total_price: roundMoney(rightPrice * matchedQuantity - rightSaving),
                    },
                ],
            };
            for (const [itemId, item] of [[leftId, leftItem], [rightId, rightItem]]) {
                const titles = lineTitles.get(itemId);
                if (!titles.includes(detail.title)) titles.push(detail.title);
                lineDetails.get(itemId).push(detail);
            }
        }

        if (offerSavings > 0) appliedOffers.push({ id: offer.id, title: offer.title, saved: offerSavings });
    }

    const pricedItems = items.map((item) => {
        const id = String(item.id);
        const quantity = Math.max(1, Number(item.quantity || 1));
        const totalPrice = roundMoney(lineTotals.get(id) || 0);
        return {
            ...item,
            discounted_price: roundMoney(totalPrice / quantity),
            total_price: totalPrice,
            combo_discount: roundMoney(lineSavings.get(id) || 0),
            combo_offer_titles: lineTitles.get(id) || [],
            combo_offer_details: lineDetails.get(id) || [],
        };
    });

    return {
        items: pricedItems,
        combo_discount: roundMoney([...lineSavings.values()].reduce((total, value) => total + value, 0)),
        offers: appliedOffers,
    };
}

export function getGuestCartSummary(minimumSpendOffers = []) {
    const baseItems = getGuestCartItems().map((item) => ({
        ...item,
        total_price: roundMoney(Number(item.discounted_price || 0) * Number(item.quantity || 1)),
    }));
    const comboPricing = applyGuestComboOffers(baseItems);
    const items = comboPricing.items;
    const subtotal = roundMoney(items.reduce((total, item) => total + item.total_price, 0));
    const shipping = roundMoney(items.reduce((total, item) => total + Number(item.shipping_fee || 0), 0));
    const minimumSpendOffer = minimumSpendOfferSummary(subtotal, minimumSpendOffers);
    const minimumSpendDiscount = Number(minimumSpendOffer?.discount_amount || 0);

    return {
        items,
        subtotal,
        shipping,
        combo_discount: comboPricing.combo_discount,
        combo_offers_applied: comboPricing.offers,
        minimum_spend_discount: minimumSpendDiscount,
        minimum_spend_offer: minimumSpendOffer,
        total: roundMoney(Math.max(0, subtotal - minimumSpendDiscount) + shipping),
        total_items: items.reduce((total, item) => total + Number(item.quantity || 1), 0),
    };
}
