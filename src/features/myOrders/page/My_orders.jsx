import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import client from "../../../lib/ApiClient";
import "../styles/Myorders.css";
import { getImageUrl } from "../../../utils/imageUrl";
import DirhamAmount from "../../../components/DirhamAmount";
import { getProductDetailsPath } from "../../../utils/productUrl";
import showToast from "../../../utils/toast";
import { FiDownload } from "react-icons/fi";
import defaultProductImage from "../../../assets/image-not-available-optimized.webp";

const formatOrderNumber = (id) => `ODC-${String(id).padStart(6, "0")}`;
const isPaidOrder = (order) => String(order?.payment_status || "").toLowerCase() === "paid";

const MyOrders = () => {

    const location = useLocation();
    const placedOrderId = location.state?.placedOrderId;
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [downloadingInvoice, setDownloadingInvoice] = useState(null);

    async function fetchOrders() {

        try {

            setLoading(true);
            setError("");

            const response = await client.get(
                "/my-orders/"
            );

            setOrders(Array.isArray(response.data) ? response.data : []);

        } catch (error) {

            console.error(
                "Failed to load orders:",
                error
            );

            setError(
                "Unable to load your orders."
            );

        } finally {

            setLoading(false);

        }

    }

    const downloadInvoice = async (orderId) => {
        if (downloadingInvoice) return;
        setDownloadingInvoice(orderId);
        try {
            const response = await client.get(`/my-orders/${orderId}/invoice/`, { responseType: "blob" });
            const blob = response.data instanceof Blob
                ? response.data
                : new Blob([response.data], { type: "application/pdf" });
            const contentDisposition = response.headers?.["content-disposition"] || "";
            const filename = contentDisposition.match(/filename="?([^";]+)"?/i)?.[1]
                || `ODC-${String(orderId).padStart(6, "0")}-tax-invoice.pdf`;
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast.success("Tax invoice PDF downloaded");
        } catch (requestError) {
            showToast.error(requestError?.response?.data?.message || "Could not download the tax invoice.");
        } finally {
            setDownloadingInvoice(null);
        }
    };

    useEffect(() => {

        const timer = window.setTimeout(() => {
            void fetchOrders();
        }, 0);

        return () => window.clearTimeout(timer);

    }, []);


    const getStatusClass = (status) => {

        switch (status?.toLowerCase()) {

            case "pending":
                return "pending";

            case "confirmed":
                return "confirmed";

            case "processing":
                return "processing";

            case "shipped":
                return "shipped";

            case "delivered":
                return "delivered";

            case "cancelled":
                return "cancelled";

            default:
                return "default";

        }

    };


    const formatDate = (date) => {

        if (!date) return "—";

        return new Date(date).toLocaleDateString(
            "en-AE",
            {
                day: "2-digit",
                month: "short",
                year: "numeric"
            }
        );

    };


    const getItemCount = (items = []) => {

        return items.reduce(
            (total, item) =>
                total + Number(item.quantity || 1),
            0
        );

    };

    const orderProducts = orders.flatMap((order) =>
        (order.items || []).map((item) => ({ order, item }))
    );


    if (loading) {

        return (

            <main className="orders-page">

                <div className="orders-state">

                    <div className="orders-loader"></div>

                    <p>
                        Loading your orders...
                    </p>

                </div>

            </main>

        );

    }


    if (error) {

        return (

            <main className="orders-page">

                <div className="orders-state orders-error">

                    <h2>
                        We couldn't load your orders
                    </h2>

                    <p>
                        {error}
                    </p>

                    <button
                        type="button"
                        onClick={fetchOrders}
                    >
                        Try Again
                    </button>

                </div>

            </main>

        );

    }


    if (!orders.length) {

        return (

            <main className="orders-page">

                <div className="orders-empty">

                    <div className="orders-empty-icon">
                        ♡
                    </div>

                    <h1>
                        No orders yet
                    </h1>

                    <p>
                        Your purchases will appear here
                        once you place your first order.
                    </p>

                </div>

            </main>

        );

    }
        return (

        <main className="orders-page">

            <div className="orders-container">

                <header className="orders-header">

                    <div>

                        <span className="orders-eyebrow">
                            PURCHASE HISTORY
                        </span>

                        <h1>
                            My Orders
                        </h1>

                        <p>
                            View and track your purchases.
                        </p>

                    </div>

                    <div className="orders-count">

                        <strong>
                            {orders.length}
                        </strong>

                        <span>
                            {orders.length === 1
                                ? "Order"
                                : "Orders"
                            }
                        </span>

                    </div>

                </header>

                {placedOrderId && (
                    <div className="order-placed-message" role="status">
                        <strong>Order placed successfully.</strong>
                        <span>Cash on Delivery order {formatOrderNumber(placedOrderId)} is listed below.</span>
                    </div>
                )}


                <div className="orders-list">

                    {orderProducts.map(({ order, item }) => (

                        <article
                            className="order-product-entry"
                            key={`${order.id}-${item.id}`}
                        >

                            <div className="order-product-order-meta">

                                <div className="order-reference">

                                    <span className="order-number">
                                        Order Number: {formatOrderNumber(order.id)}
                                    </span>

                                    <span className="order-separator">
                                        •
                                    </span>

                                    <span className="order-date">
                                        {formatDate(order.created_at)}
                                    </span>

                                </div>


                                <span
                                    className={`order-status ${getStatusClass(order.status)}`}
                                >
                                    {order.status}
                                </span>

                                {order.payment_method === "COD" && (
                                    <span className="order-cod-badge">Cash on Delivery</span>
                                )}

                            </div>


                            <Link
                                className="order-product"
                                to={getProductDetailsPath({
                                    name: item.product_name,
                                    id: item.product,
                                })}
                                aria-label={`View ${item.product_name || "product"} details`}
                            >

                                <div className="order-product-image">

                                    <img
                                        src={
                                            item.product_image
                                                ? getImageUrl(item.product_image)
                                                : defaultProductImage
                                        }
                                        alt={item.product_name || "Product"}
                                    />

                                </div>


                                <div className="order-product-info">

                                    <h2>
                                        {item.product_name}
                                    </h2>


                                    <div className="order-product-meta">

                                        {item.color && (
                                            <span>
                                                {item.color}
                                            </span>
                                        )}

                                        {item.size && (
                                            <>
                                                {item.color && <i>•</i>}
                                                <span>
                                                    {item.unit_type ? `${item.unit_type}: ${item.size}` : item.size}
                                                </span>
                                            </>
                                        )}

                                    </div>


                                    <div className="order-product-quantity">

                                        <span>
                                            Qty
                                        </span>

                                        <strong>
                                            {item.quantity || 1}
                                        </strong>

                                    </div>

                                </div>

                            </Link>


                            <footer className="order-product-order-footer">

                                <div className="order-items-total">

                                    {getItemCount(order.items)}

                                    {" "}

                                    {getItemCount(order.items) === 1
                                        ? "item"
                                        : "items"
                                    }

                                </div>


                                <div className="order-total">

                                    <span>
                                        Order Total
                                    </span>

                                    <strong>
                                        <DirhamAmount value={order.total_amount || 0} />
                                    </strong>

                                </div>

                                {isPaidOrder(order) && (
                                    <button
                                        type="button"
                                        className="order-invoice-button"
                                        onClick={() => downloadInvoice(order.id)}
                                        disabled={downloadingInvoice === order.id}
                                        aria-label={`Download invoice for ${formatOrderNumber(order.id)}`}
                                        title="Download invoice"
                                    >
                                        <FiDownload aria-hidden="true" />
                                        {downloadingInvoice === order.id ? "Preparing..." : "Download invoice"}
                                    </button>
                                )}

                            </footer>

                        </article>

                    ))}

                </div>

            </div>

        </main>

    );

};

export default MyOrders;
