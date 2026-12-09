function roundMoney(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) / 100 : 0;
}

function getItemTotal(item) {
    return Number(item?.totalPrice ?? item?.total_price ?? 0);
}

function getItemQuantity(item) {
    return Math.max(0, Number(item?.quantity || 0));
}

function getOfferDetails(item) {
    const details = item?.comboOfferDetails ?? item?.combo_offer_details;
    return Array.isArray(details) ? details : [];
}

export function getComboCartDisplayItems(items = []) {
    const sourceItems = Array.isArray(items) ? items : [];
    const itemsById = new Map(sourceItems.map((item) => [String(item.id), item]));
    const quantityLeft = new Map(sourceItems.map((item) => [String(item.id), getItemQuantity(item)]));
    const allocatedTotals = new Map(sourceItems.map((item) => [String(item.id), 0]));
    const pairDetails = new Map();

    sourceItems.forEach((item) => {
        getOfferDetails(item).forEach((detail) => {
            if (!Array.isArray(detail.line_ids) || detail.line_ids.length !== 2) return;
            const lineIds = detail.line_ids.map(String);
            const key = JSON.stringify([String(detail.id), ...[...lineIds].sort()]);
            if (!pairDetails.has(key)) pairDetails.set(key, { detail, lineIds });
        });
    });

    const displayItems = [];
    pairDetails.forEach(({ detail, lineIds }, key) => {
        const [firstId, secondId] = lineIds;
        const firstItem = itemsById.get(firstId);
        const secondItem = itemsById.get(secondId);
        if (!firstItem || !secondItem) return;

        const requestedQuantity = Math.max(0, Number(detail.quantity || 0));
        const quantity = Math.min(
            requestedQuantity,
            quantityLeft.get(firstId) || 0,
            quantityLeft.get(secondId) || 0,
        );
        if (!quantity) return;

        quantityLeft.set(firstId, quantityLeft.get(firstId) - quantity);
        quantityLeft.set(secondId, quantityLeft.get(secondId) - quantity);

        const ratio = requestedQuantity ? quantity / requestedQuantity : 0;
        (Array.isArray(detail.line_totals) ? detail.line_totals : []).forEach((line) => {
            const lineId = String(line.id);
            if (!allocatedTotals.has(lineId)) return;
            const allocated = roundMoney(Number(line.total_price || 0) * ratio);
            allocatedTotals.set(lineId, roundMoney(allocatedTotals.get(lineId) + allocated));
        });

        displayItems.push({
            type: "combo",
            id: "combo:" + key,
            offer: detail,
            items: [firstItem, secondItem],
            quantity,
            totalPrice: roundMoney(Number(detail.pair_total || 0) * quantity),
        });
    });

    sourceItems.forEach((item) => {
        const itemId = String(item.id);
        const quantity = quantityLeft.get(itemId) || 0;
        if (!quantity) return;
        const totalPrice = roundMoney(Math.max(0, getItemTotal(item) - (allocatedTotals.get(itemId) || 0)));
        const originalQuantity = getItemQuantity(item);
        const displayItem = {
            ...item,
            quantity,
            totalPrice,
            total_price: totalPrice,
        };
        if (quantity !== originalQuantity) {
            const remainingUnitPrice = originalQuantity ? roundMoney(totalPrice / quantity) : 0;
            displayItem.price = remainingUnitPrice;
            displayItem.discountedPrice = remainingUnitPrice;
            displayItem.discounted_price = remainingUnitPrice;
        }
        displayItems.push({
            type: "product",
            id: "product:" + itemId,
            item: displayItem,
        });
    });

    return displayItems;
}
