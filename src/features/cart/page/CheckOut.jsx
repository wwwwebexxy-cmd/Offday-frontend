import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../../lib/ApiClient";
import "../style/Checkout.css";
import { getImageUrl } from "../../../utils/imageUrl";
import showToast from "../../../utils/toast";
import { GetcartProduct, saveComboQuantity } from "../api/Cart_api";
import { clearCouponApplication, isInactiveCouponError } from "../../coupon/couponState";
import DirhamAmount from "../../../components/DirhamAmount";
import {
    buildWhatsAppCheckoutUrl,
    CHECKOUT_PAYMENT_OPTIONS,
    CHECKOUT_WHATSAPP_NUMBER,
} from "../checkoutOptions";
import { getComboCartDisplayItems } from "../utils/comboCartPresentation";

const Checkout = () => {

    const navigate = useNavigate();
    const ORDER_REQUEST_TIMEOUT = 35000;

    const [addresses, setAddresses] = useState([]);
    const [cartItems, setCartItems] = useState([]);
    const [selectedAddress, setSelectedAddress] = useState(null);

    const [cartSummary, setCartSummary] = useState({
        subtotal: 0,
        shipping: 0,
        total: 0,
        discount: 0,
        comboDiscount: 0,
        minimumSpendDiscount: 0,
        minimumSpendOffer: null,
    });

    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [updatingComboId, setUpdatingComboId] = useState(null);
    const comboUpdatePending = useRef(false);
    const [checkoutError, setCheckoutError] = useState("");
    const cartDisplayItems = getComboCartDisplayItems(cartItems);
    const fetchAddresses = useCallback(async () => {

        try {

            const response = await client.get("addresses/");

            setAddresses(response.data);

            if (response.data.length > 0) {

                setSelectedAddress(response.data[0].id);

            }

        } catch (error) {

            console.log(error);

        }

    }, []);

    const fetchCart = useCallback(async () => {

        try {

            const cartData = await GetcartProduct({ timeout: ORDER_REQUEST_TIMEOUT });

            const currentCart = cartData || {};
            const inactiveItems = (Array.isArray(currentCart.items) ? currentCart.items : []).filter((item) => item.coupon_status === "COUPON_INACTIVE");
            inactiveItems.forEach((item) => clearCouponApplication(item.product, item.coupon_code));

            setCartItems(currentCart.items || []);

            setCartSummary({
                subtotal: Number(currentCart.subtotal || 0),
                shipping: Number(currentCart.shipping || 0),
                total: Number(currentCart.total || 0),
                discount: Number(currentCart.discount || 0),
                comboDiscount: Number(currentCart.combo_discount || 0),
                minimumSpendDiscount: Number(currentCart.minimum_spend_discount ?? currentCart.minimum_spend_offer?.discount_amount ?? 0),
                minimumSpendOffer: currentCart.minimum_spend_offer || null,
            });

            return currentCart;

        } catch (error) {

            console.log(error);
            setCheckoutError("Could not refresh your cart. Please try again.");
            return null;

        }

    }, []);

    const changeComboQuantity = async (entry, delta) => {
        if (comboUpdatePending.current || processing || (delta < 0 && entry.quantity <= 1)) return;
        comboUpdatePending.current = true;
        setUpdatingComboId(entry.id);
        try {
            await saveComboQuantity(entry, delta);
            await fetchCart();
            setCheckoutError("");
        } catch (error) {
            showToast.error(error?.response?.data?.message || error?.message || "Could not update the combo quantity");
            await fetchCart();
        } finally {
            comboUpdatePending.current = false;
            setUpdatingComboId(null);
        }
    };

    useEffect(() => {
        const loadCheckout = async () => {
            await Promise.all([
                fetchAddresses(),
                fetchCart()
            ]);

            setLoading(false);
        };

        loadCheckout();
    }, [fetchAddresses, fetchCart]);

    const placeOrder = async () => {

        if (processing || comboUpdatePending.current) return;

        if (!selectedAddress) {

            alert("Please select delivery address");

            return;

        }

        try {

            setProcessing(true);
            setCheckoutError("");

            const latestCart = await fetchCart();
            if (!latestCart) {
                setProcessing(false);
                return;
            }

            const inactiveItems = (Array.isArray(latestCart.items) ? latestCart.items : []).filter((item) => item.coupon_status === "COUPON_INACTIVE");
            if (inactiveItems.length) {
                inactiveItems.forEach((item) => clearCouponApplication(item.product, item.coupon_code));
                setCheckoutError("This coupon is no longer active. Your cart has been updated.");
                showToast.warning("This coupon is no longer active. Your cart has been updated.");
                setProcessing(false);
                return;
            }

            const selectedAddressDetails = addresses.find((address) => address.id === selectedAddress);
            const whatsappUrl = buildWhatsAppCheckoutUrl({
                address: selectedAddressDetails,
                items: latestCart.items || [],
                total: latestCart.total || cartSummary.total,
            });

            window.location.assign(whatsappUrl);

        } catch (error) {

            console.log(error);
            if (isInactiveCouponError(error)) {
                const responseData = error.response?.data || {};
                clearCouponApplication(null, responseData.coupon_code);
                setCheckoutError("This coupon is no longer active. Your cart has been updated.");
                showToast.warning("This coupon is no longer active. Your cart has been updated.");
                await fetchCart();
            } else {
                setCheckoutError(
                    error.response?.data?.message
                        || "WhatsApp ordering is not set up yet. Please check back soon."
                );
            }

            setProcessing(false);

        }

    };

    if (loading) {

        return (

            <div className="checkout-loading">

                Loading...

            </div>

        );

    }
        return (

        <div className="offday-checkout">

            <div className="offday-checkout-header">

                <h1 className="offday-checkout-title">

                    Checkout

                </h1>

                <p className="offday-checkout-subtitle">

                    Add your delivery details, then continue directly to WhatsApp.

                </p>

                {checkoutError && <p className="coupon-inactive-warning" role="alert">{checkoutError}</p>}

            </div>

            <div className="offday-checkout-wrapper">

                <div className="offday-checkout-left">

                    <div className="offday-checkout-card">

                        <div className="offday-card-header">

                            <h2>

                                Delivery Address

                            </h2>

                            <button
                                className="offday-add-address-btn"
                                onClick={() => navigate("/profile")}
                            >

                                + Add Address

                            </button>

                        </div>

                        {

                            addresses.length === 0 ?

                                <div className="offday-empty-box">

                                    <p>

                                        No address found

                                    </p>

                                </div>

                                :

                                addresses.map((address) => (

                                    <div
                                        key={address.id}
                                        className={`offday-address-card ${
                                            selectedAddress === address.id
                                                ? "active"
                                                : ""
                                        }`}
                                        onClick={() =>
                                            setSelectedAddress(address.id)
                                        }
                                    >

                                        <input
                                            type="radio"
                                            checked={
                                                selectedAddress === address.id
                                            }
                                            onChange={() =>
                                                setSelectedAddress(address.id)
                                            }
                                        />

                                        <div className="offday-address-info">

                                            <h4>

                                                {address.full_name}

                                            </h4>

                                            <p>

                                                {address.phone}

                                            </p>

                                            <p>

                                                {address.address_line}

                                            </p>

                                            <p>

                                                {address.city}{address.emirate ? `, ${address.emirate}` : ""},{" "}
                                                {address.postal_code}

                                            </p>

                                            <p>

                                                {address.country}

                                            </p>

                                        </div>

                                    </div>

                                ))

                        }

                    </div>

                    <div className="offday-checkout-card">

                        <h2>

                            Order Method

                        </h2>

                        <div className="offday-payment-card">

                            <div className="offday-payment-title">

                            Choose how to place your order

                            </div>

                            <p>

                                {CHECKOUT_WHATSAPP_NUMBER
                                    ? "Your order will be confirmed through WhatsApp."
                                    : "WhatsApp ordering will be available soon."}

                            </p>

                            {CHECKOUT_PAYMENT_OPTIONS.map((option) => (
                                <div className="offday-payment-option active" key={option.value}>
                                    <span>
                                        <strong>{option.title}</strong>
                                        <small>{option.description}</small>
                                    </span>
                                </div>
                            ))}

                        </div>

                    </div>

                </div>

                <div className="offday-checkout-right">

                    <div className="offday-checkout-card">

                        <h2>

                            Order Summary

                        </h2>

                        {

                            cartItems.length === 0 ?

                                <div className="offday-empty-box">

                                    <p>

                                        Your cart is empty

                                    </p>

                                </div>

                                :

                                cartDisplayItems.map((entry) => {
                                    if (entry.type === "combo") {
                                        const [first, second] = entry.items;
                                        return (
                                            <div key={entry.id} className="offday-summary-item offday-summary-combo-item">
                                                <div className="offday-summary-combo-pair">
                                                    <div className="offday-summary-combo-product">
                                                        <img src={getImageUrl(first.product_image || first.image)} alt="" />
                                                        <strong>{first.product_name || first.name}</strong>
                                                        <small>{[first.color, first.size].filter(Boolean).join(" · ")}</small>
                                                    </div>
                                                    <span className="offday-summary-combo-plus" aria-hidden="true">+</span>
                                                    <div className="offday-summary-combo-product">
                                                        <img src={getImageUrl(second.product_image || second.image)} alt="" />
                                                        <strong>{second.product_name || second.name}</strong>
                                                        <small>{[second.color, second.size].filter(Boolean).join(" · ")}</small>
                                                    </div>
                                                </div>
                                                <div className="offday-summary-details">
                                                    <p className="cart-combo-label">COMBO OFFER</p>
                                                    <h4>{entry.offer.title || "Combo offer"}</h4>
                                                    <div className="offday-summary-combo-quantity">
                                                        <button type="button" aria-label="Decrease combo quantity" disabled={entry.quantity <= 1 || Boolean(updatingComboId) || processing} onClick={() => changeComboQuantity(entry, -1)}>−</button>
                                                        <span>Qty: {entry.quantity} combo{entry.quantity === 1 ? "" : "s"}</span>
                                                        <button type="button" aria-label="Increase combo quantity" disabled={Boolean(updatingComboId) || processing} onClick={() => changeComboQuantity(entry, 1)}>+</button>
                                                    </div>
                                                </div>
                                                <div className="offday-summary-price offday-summary-combo-price">
                                                    <span>Combo price</span>
                                                    <DirhamAmount value={entry.totalPrice} />
                                                </div>
                                            </div>
                                        );
                                    }

                                    const item = entry.item;
                                    return (
                                        <div key={item.id} className="offday-summary-item">
                                            <div className="offday-summary-image">
                                                <img src={getImageUrl(item.product_image || item.image)} alt={item.product_name || item.name} />
                                            </div>
                                            <div className="offday-summary-details">
                                                <h4>{item.product_name || item.name}</h4>
                                                {item.variant_size !== null && <p>{item.unit_type || "Variant Option"} : {item.size}</p>}
                                                <p>Color : {item.color}</p>
                                                {item.coupon_status === "COUPON_INACTIVE" && <p className="coupon-inactive-warning" role="alert">This coupon is no longer active.</p>}
                                                <p>Qty : {item.quantity}</p>
                                            </div>
                                            <div className="offday-summary-price"><DirhamAmount value={Number(item.totalPrice ?? item.total_price)} /></div>
                                        </div>
                                    );
                                })


                        }

                        <div className="offday-summary-total">
                                                        <div className="offday-summary-row">

                                <span className="offday-subtotal-label">

                                    <span>Subtotal</span>
                                    <small>Inclusive of 5% VAT</small>

                                </span>

                                <span>

                                            <DirhamAmount value={cartSummary.subtotal} />

                                </span>

                            </div>

                            {cartSummary.comboDiscount > 0 && <div className="offday-summary-row cart-combo-savings"><span>Combo offer savings included</span><span><DirhamAmount value={cartSummary.comboDiscount} /></span></div>}

                            {cartSummary.minimumSpendOffer && <div className={`cart-minimum-spend-offer${cartSummary.minimumSpendOffer.qualified ? " is-unlocked" : ""}`} role="status">
                                {cartSummary.minimumSpendOffer.qualified
                                    ? <strong>{cartSummary.minimumSpendOffer.title} applied</strong>
                                    : <span>Spend <DirhamAmount value={cartSummary.minimumSpendOffer.remaining_amount} /> more to unlock {cartSummary.minimumSpendOffer.discount_type === "FIXED" ? <><DirhamAmount value={cartSummary.minimumSpendOffer.discount_value} /> off</> : `${Number(cartSummary.minimumSpendOffer.discount_value)}% off`} on orders over <DirhamAmount value={cartSummary.minimumSpendOffer.minimum_spend} />.</span>}
                            </div>}

                            {cartSummary.minimumSpendDiscount > 0 && <div className="offday-summary-row cart-minimum-spend-discount"><span>{cartSummary.minimumSpendOffer?.title || "Minimum spend offer"}</span><span>-<DirhamAmount value={cartSummary.minimumSpendDiscount} /></span></div>}

                            {/* <div className="offday-summary-row">

                                <span>

                                    Offer Discount

                                </span>

                                <span
                                    style={{
                                        color: "#1d9d55",
                                        fontWeight: "600",
                                    }}
                                >

                                    <DirhamAmount value={-cartSummary.discount} />

                                </span>

                            </div> */}

                            {cartSummary.shipping > 0 && (
                                <div className="offday-summary-row">

                                    <span>

                                        Shipping

                                    </span>

                                    <span>

                                        <DirhamAmount value={cartSummary.shipping} />

                                    </span>

                                </div>
                            )}

                            <div className="offday-summary-row">

                                <span>

                                    VAT (5%)

                                </span>

                                <span>

                                    Included

                                </span>

                            </div>

                            <div className="offday-summary-divider"></div>

                            <div className="offday-grand-total">

                                <div>

                                    <h3>

                                        Total

                                    </h3>

                                </div>

                                <h2>

                                            <DirhamAmount value={cartSummary.total} />

                                </h2>

                            </div>

                        </div>

                        <button
                            className="offday-checkout-btn"
                            onClick={placeOrder}
                            disabled={processing || Boolean(updatingComboId) || cartItems.length === 0 || !CHECKOUT_WHATSAPP_NUMBER}
                        >

                            {

                                processing

                                    ?

                                    "Placing order..."

                                    :

                                    CHECKOUT_WHATSAPP_NUMBER ? "Continue via WhatsApp" : "Ordering unavailable"

                            }

                        </button>

                        <p className="offday-payment-note">

                            CHECKOUT_WHATSAPP_NUMBER
                                ? "Your name, phone, address, items, and total will open in WhatsApp."
                                : "WhatsApp ordering will be available soon."

                        </p>

                    </div>

                </div>

            </div>

        </div>

    );

};

export default Checkout;
