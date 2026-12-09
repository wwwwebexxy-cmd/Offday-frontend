import React, { useEffect, useRef, useState } from "react";
import "../style/Cart.css";
import { AiOutlineDoubleRight } from "react-icons/ai";
import Cart_query from "../queries/Cart_query";
import { RemoveCart, saveQuantity } from "../api/Cart_api";
import { Link, useNavigate } from "react-router-dom";
import showToast from "../../../utils/toast";
import { getImageUrl } from "../../../utils/imageUrl";
import { clearCouponApplication, isInactiveCouponError } from "../../coupon/couponState";
import DirhamAmount from "../../../components/DirhamAmount";
import { getProductDetailsPath } from "../../../utils/productUrl";
import { getComboCartDisplayItems } from "../utils/comboCartPresentation";

function Cart_page() {

    const navigate = useNavigate();

    const {
        data,
        isLoading,
        error,
        refetch
    } = Cart_query();

    const [cartItems, setCartItems] = useState([]);

    const timers = useRef({});
    const inactiveCouponsNotified = useRef(new Set());

    useEffect(() => {

        if (data?.items) {

            const nextItems = (Array.isArray(data.items) ? data.items : []).map(item => ({

        id: item.id,

        product: item.product,

        variant: item.variant,

        variant_size: item.variant_size,

        name: item.product_name || "Unknown Product",

        image: item.product_image || "",

        color: item.color || "",

        size: item.size || "",

        unit_type: item.unit_type || "",

        price: Number(item.discounted_price ?? item.original_price ?? 0),
        discountedPrice: Number(item.discounted_price ?? item.original_price ?? 0),

        originalPrice: Number(item.original_price || 0),

        discount: Number(item.discount_amount || 0),

        totalPrice: Number(item.total_price ?? 0),

        couponCode: item.coupon_code || "",

        comboOfferTitles: Array.isArray(item.combo_offer_titles) ? item.combo_offer_titles : [],

        comboOfferDetails: Array.isArray(item.combo_offer_details) ? item.combo_offer_details : [],

        couponStatus: item.coupon_status || "",

        quantity: item.quantity || 1,

        stock: item.stock === null || item.stock === undefined ? null : Number(item.stock)
    }));

            nextItems.filter((item) => item.couponStatus === "COUPON_INACTIVE").forEach((item) => {
                clearCouponApplication(item.product, item.couponCode);
                const notificationKey = `${item.product}:${item.couponCode}`;
                if (!inactiveCouponsNotified.current.has(notificationKey)) {
                    inactiveCouponsNotified.current.add(notificationKey);
                    showToast.warning("This coupon is no longer active.");
                }
            });
            setCartItems(nextItems);

        }

    }, [data]);

    const updateQuantity = (id, quantity) => {

        setCartItems(prev =>
            prev.map(item => {

                if (item.id !== id)
                    return item;

                clearTimeout(
                    timers.current[id]
                );

                timers.current[id] = setTimeout(async () => {

                    try {

                        await saveQuantity(
                            id,
                            quantity
                        );

                        await refetch();

                    } catch (err) {
                        if (isInactiveCouponError(err)) {
                            const item = cartItems.find((cartItem) => cartItem.id === id);
                            clearCouponApplication(item?.product, item?.couponCode);
                            showToast.warning("This coupon is no longer active.");
                        }
                        console.log(err);

                    }

                }, 500);

                return {
                    ...item,
                    quantity
                };

            })
        );

    };

    const increaseQuantity = (id) => {

        const item = cartItems.find(
            item => item.id === id
        );

        if (!item) {
            return;
        }

        if (item.stock !== null && item.stock !== undefined && item.quantity >= Number(item.stock)) {

            showToast.error(
                `Only ${item.stock} item${item.stock > 1 ? "s" : ""} available in stock`
            );

            return;
        }

        const newQuantity = item.quantity + 1;

        setCartItems(prev =>
            prev.map(cart =>
                cart.id === id
                    ? {
                        ...cart,
                        quantity: newQuantity
                    }
                    : cart
            )
        );

        clearTimeout(timers.current[id]);

        timers.current[id] = setTimeout(async () => {

            try {

                await saveQuantity(
                    id,
                    newQuantity
                );

                await refetch();

            } catch (error) {

                if (isInactiveCouponError(error)) {
                    const latestItem = cartItems.find((cartItem) => cartItem.id === id);
                    clearCouponApplication(latestItem?.product, latestItem?.couponCode);
                    showToast.warning("This coupon is no longer active.");
                }

                showToast.error(
                    "Failed to update quantity"
                );

                console.log(error);

            }

        }, 500);

    };

    const decreaseQuantity = (id) => {

        const item = cartItems.find(
            i => i.id === id
        );

        if (!item)
            return;

        updateQuantity(
            id,
            Math.max(
                1,
                item.quantity - 1
            )
        );

    };

    const removeItem = async (id) => {

        try {

            await RemoveCart(id);

            showToast.success(
                "Item removed from cart"
            );

            await refetch();

        } catch (err) {

            console.log(err);

        }

    };

    const changeComboQuantity = async (entry, delta) => {
        if (!entry || !delta || (delta < 0 && entry.quantity <= 1)) return;

        const updates = entry.items.map((item) => ({
            item,
            quantity: Math.max(0, Number(item.quantity || 1) + delta),
        }));
        const unavailable = updates.find(({ item, quantity }) => (
            delta > 0
            && item.stock !== null
            && item.stock !== undefined
            && quantity > Number(item.stock)
        ));
        if (unavailable) {
            showToast.error("One of the combo products does not have enough stock");
            return;
        }

        setCartItems((currentItems) => currentItems.flatMap((item) => {
            const update = updates.find((row) => String(row.item.id) === String(item.id));
            if (!update) return [item];
            return update.quantity > 0 ? [{ ...item, quantity: update.quantity }] : [];
        }));

        try {
            for (const { item, quantity } of updates) {
                if (quantity > 0) await saveQuantity(item.id, quantity);
                else await RemoveCart(item.id);
            }
            await refetch();
        } catch (error) {
            console.log(error);
            showToast.error("Could not update the combo quantity");
            await refetch();
        }
    };

    const removeCombo = async (entry) => {
        try {
            for (const item of entry.items) {
                const remainingQuantity = Math.max(0, Number(item.quantity || 1) - entry.quantity);
                if (remainingQuantity > 0) await saveQuantity(item.id, remainingQuantity);
                else await RemoveCart(item.id);
            }
            showToast.success("Combo removed from bag");
            await refetch();
        } catch (error) {
            console.log(error);
            showToast.error("Could not remove the combo");
            await refetch();
        }
    };

    const subtotal =
        Number(data?.subtotal || 0);

    const shipping =
        Number(data?.shipping || 0);

    const total =
        Number(data?.total || 0);
    const minimumSpendOffer = data?.minimum_spend_offer;
    const minimumSpendDiscount = Number(data?.minimum_spend_discount ?? minimumSpendOffer?.discount_amount ?? 0);
    const cartDisplayItems = getComboCartDisplayItems(cartItems);

    if (isLoading)
        return <p>Loading...</p>;

    if (error)
        return <p>Something went wrong</p>;

    return (
        <div className="checkout-page">

            <div
                className="toshop"
                style={{
                    paddingLeft: "10px"
                }}
            >
                <Link to="/shop">
                    Shop
                </Link>

                <AiOutlineDoubleRight />
            </div>

            <div className="checkout-container">

                <aside className="order-summary">

                    <h2>
                        Cart Items
                    </h2>

                    {
                        cartItems.length > 0
                            ? (

                                cartDisplayItems.map((entry) => {
                                    if (entry.type === "combo") {
                                        const [first, second] = entry.items;
                                        return (
                                            <div className="product product-combo" key={entry.id}>
                                                <div className="combo-cart-body">
                                                    <div className="combo-cart-pair">
                                                        <div className="combo-cart-product">
                                                            <img src={getImageUrl(first.image || first.product_image)} alt="" />
                                                            <strong>{first.name || first.product_name}</strong>
                                                            <small>{[first.color, first.size].filter(Boolean).join(" · ")}</small>
                                                        </div>
                                                        <span className="combo-cart-plus" aria-hidden="true">+</span>
                                                        <div className="combo-cart-product">
                                                            <img src={getImageUrl(second.image || second.product_image)} alt="" />
                                                            <strong>{second.name || second.product_name}</strong>
                                                            <small>{[second.color, second.size].filter(Boolean).join(" · ")}</small>
                                                        </div>
                                                    </div>
                                                    <div className="product-details combo-cart-offer-details">
                                                        <p className="cart-combo-label">COMBO OFFER</p>
                                                        <h4>{entry.offer.title || "Combo offer"}</h4>
                                                        <p>{entry.quantity} combo{entry.quantity === 1 ? "" : "s"}</p>
                                                        <div className="quantity-box">
                                                            <button aria-label="Decrease combo quantity" disabled={entry.quantity <= 1} onClick={() => changeComboQuantity(entry, -1)}>-</button>
                                                            <span>{entry.quantity}</span>
                                                            <button aria-label="Increase combo quantity" onClick={() => changeComboQuantity(entry, 1)}>+</button>
                                                        </div>
                                                        <button className="cart_remove-btn" onClick={() => removeCombo(entry)}>Remove combo</button>
                                                    </div>
                                                </div>
                                                <div className="cart-price cart-combo-price">
                                                    <span>Combo price</span>
                                                    <h5><DirhamAmount value={entry.totalPrice} /></h5>
                                                </div>
                                            </div>
                                        );
                                    }

                                    const cart = entry.item;
                                    return (
                                        <div className="product" key={cart.id}>
                                            <img
                                                src={getImageUrl(cart.image)}
                                                alt={cart.name}
                                                onClick={() => navigate(
                                                    getProductDetailsPath({ name: cart.name, id: cart.product }),
                                                    { state: { variantId: cart.variant, sizeId: cart.variant_size } },
                                                )}
                                            />
                                            <div className="product-details">
                                                <h4>{cart.name}</h4>
                                                {cart.couponStatus === "COUPON_INACTIVE" && <p className="coupon-inactive-warning" role="alert">This coupon is no longer active.</p>}
                                                <p>Color : {cart.color}</p>
                                                {cart.variant_size !== null && <p>{cart.unit_type || "Variant Option"} : {cart.size}</p>}
                                                <div className="quantity-box">
                                                    <button onClick={() => decreaseQuantity(cart.id)}>-</button>
                                                    <span>{cart.quantity}</span>
                                                    <button onClick={() => increaseQuantity(cart.id)}>+</button>
                                                </div>
                                                <button className="cart_remove-btn" onClick={() => removeItem(cart.id)}>Remove</button>
                                            </div>
                                            <div className="cart-price">
                                                {cart.originalPrice > cart.price && <del><DirhamAmount value={cart.originalPrice * cart.quantity} /></del>}
                                                <h5><DirhamAmount value={cart.totalPrice} /></h5>
                                            </div>
                                        </div>
                                    );
                                })
                            )
                            : (

                                <p>
                                    Cart is empty
                                </p>

                            )
                    }

                </aside>

                <div className="checkout-right">

                    <div className="sticky-summary">

                        <div className="Checkout_card">

                            <div className="price-row">

                                <span>
                                    Subtotal
                                </span>

                                <span>
                                    <DirhamAmount value={subtotal} />
                                </span>

                            </div>

                            {Number(data?.combo_discount || 0) > 0 && <p className="cart-combo-savings">Combo offer savings included: <DirhamAmount value={data.combo_discount} /></p>}

                            {minimumSpendOffer && <div className={`cart-minimum-spend-offer${minimumSpendOffer.qualified ? " is-unlocked" : ""}`} role="status">
                                {minimumSpendOffer.qualified
                                    ? <strong>{minimumSpendOffer.title} applied</strong>
                                    : <span>Spend <DirhamAmount value={minimumSpendOffer.remaining_amount} /> more to unlock {minimumSpendOffer.discount_type === "FIXED" ? <><DirhamAmount value={minimumSpendOffer.discount_value} /> off</> : `${Number(minimumSpendOffer.discount_value)}% off`} on orders over <DirhamAmount value={minimumSpendOffer.minimum_spend} />.</span>}
                            </div>}

                            {minimumSpendDiscount > 0 && <div className="price-row cart-minimum-spend-discount"><span>{minimumSpendOffer?.title || "Minimum spend offer"}</span><span>-<DirhamAmount value={minimumSpendDiscount} /></span></div>}

                            {shipping > 0 && (
                                <div className="price-row">

                                    <span>
                                        Shipping
                                    </span>

                                    <span>
                                        <DirhamAmount value={shipping} />
                                    </span>

                                </div>
                            )}

                            <div className="total-row">

                                <span>
                                    Total
                                </span>

                                <span>
                                    <DirhamAmount value={total} />
                                </span>

                            </div>

                            <button

                                className="continue-btn"

                                disabled={
                                    cartItems.length === 0
                                }

                                onClick={() =>
                                    navigate("/checkoutpage")
                                }

                            >
                                Proceed to Checkout

                            </button>

                        </div>

                    </div>

                </div>

            </div>

        </div>

    );

}

export default Cart_page;
