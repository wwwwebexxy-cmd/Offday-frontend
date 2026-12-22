import { FiArrowRight } from "react-icons/fi";
import { useState } from "react";
import "./../Contact.css"
import { getAuthValue } from "../features/auth/authUtils";
import { WHATSAPP_NUMBER } from "../config/contact";

const ContactUs = () => {
    const [formData, setFormData] = useState(() => ({
        name: getAuthValue("first_name"),
        email: getAuthValue("email"),
        phone: "",
        subject: "",
        message: "",
    }));

    const handleChange = (e) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value,
        });
    };

    const sendWhatsApp = (e) => {
        e.preventDefault();

        const { name, email, phone, subject, message } = formData;

        if (!name || !email || !phone || !subject || !message) {
            alert("Please fill in all fields.");
            return;
        }

        if (!WHATSAPP_NUMBER) {
            alert("WhatsApp contact is not configured yet.");
            return;
        }

        const text = `Hello Team,

Name: ${name}

Email: ${email}

Phone: ${phone}

Subject: ${subject}

Message:
${message}

Thank you.`;

        const messageWindow = window.open(
            `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`,
            "_blank",
            "noopener,noreferrer"
        );
        if (messageWindow) messageWindow.opener = null;
    };

    return (
        <div className="contact-page">

            <div className="contact-header">

                <span className="contact-tag">
                    CONTACT US
                </span>

                <h1>
                    Have a question about OFFDAY?
                </h1>

                <p>
                    Message our team about orders, sizing and our
                    collections. Fill out the form below to reach us
                    directly on WhatsApp.
                </p>

            </div>

            <div className="contact-container">

                {/* Left */}

                <div className="contact-info">

                    <h2>Contact our team</h2>

                    <div className="info-box">

                        <h4>Enquiries</h4>

                        <p>
                            Orders and collections
                        </p>

                        <p>
                            Tell us which piece or order you have a question about.
                        </p>

                    </div>

                    <div className="info-box">

                        <h4>What to include</h4>

                        <p>
                            Share your order number, size or product details when relevant.
                        </p>

                    </div>

                    <div className="info-box">

                        <h4>Product details</h4>

                        <p>
                            Send us a WhatsApp message and our team will help with fit, availability or your order.
                        </p>

                    </div>

                </div>

                {/* Right */}

                <form
                    className="contact-form"
                    onSubmit={sendWhatsApp}
                >

                    <div className="input-group">

                        <label>
                            Full Name
                        </label>

                        <input
                            type="text"
                            name="name"
                            value={formData.name}
                            onChange={handleChange}
                        />



                    </div>

                    <div className="input-group">

                        <label>
                            Email Address
                        </label>

                        <input
                            type="email"
                            name="email"
                            value={formData.email}
                            onChange={handleChange}
                        />

                    </div>

                    <div className="input-group">

                        <label>
                            Phone Number
                        </label>

                        <input
                            type="text"
                            name="phone"
                            placeholder="Enter your phone number"
                            value={formData.phone}
                            onChange={handleChange}
                        />

                    </div>

                    <div className="input-group">

                        <label>
                            Subject
                        </label>

                        <select
                            name="subject"
                            value={formData.subject}
                            onChange={handleChange}
                        >

                            <option value="">
                                Select a Subject
                            </option>

                            <option>
                                Product Enquiry
                            </option>

                            <option>
                                Availability enquiry
                            </option>

                            <option>
                                Quotation request
                            </option>

                            <option>
                                Product information
                            </option>

                            <option>
                                Supply support
                            </option>

                            <option>
                                General enquiry
                            </option>

                        </select>

                    </div>

                    <div className="input-group">

                        <label>
                            Message
                        </label>

                        <textarea
                            rows="6"
                            name="message"
                            placeholder="Write your message..."
                            value={formData.message}
                            onChange={handleChange}
                        />

                    </div>

                    <button
                        className="whatsapp-btn"
                        type="submit"
                    >

                        Send via WhatsApp <FiArrowRight aria-hidden="true" />

                    </button>

                </form>

            </div>

        </div>
    );
};

export default ContactUs;
