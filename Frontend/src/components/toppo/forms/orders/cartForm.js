import React, { useContext, useState, useEffect } from 'react';
import { Form, Button } from '@themesberg/react-bootstrap';
import { Context } from '../../../../context/Context';
import { CartContext } from '../../../../context/CartContext';
import axios from '../../../../config/axios';
import { simpleAlert } from "../../../alerts/Alerts";
import { useNavigate } from "react-router-dom";

const CartForm = ({ totalPrice }) => {
    const navigate = useNavigate();
    const [auth] = useContext(Context);
    const { cart } = useContext(CartContext);

    const [cities, setCities] = useState({});
const [departments, setDepartments] = useState([]);
const [selectedDepartment, setSelectedDepartment] = useState(auth?.department || '');
const [selectedCity, setSelectedCity] = useState(auth?.city || '');


    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        address: '',
        city: '',
        state: '',
        note: '',
    });

    useEffect(() => {
        if (auth) {
            setFormData({
                firstName: auth.first_name || '',
                lastName: auth.last_name || '',
                email: auth.email || '',
                phone: auth.phone || '',
                address: auth.address || '',
                city: auth.city || '',
                state: auth.department || '',
                note: '',
            });
        }
    }, [auth]);

    useEffect(() => {
    if (auth) {
        setFormData({
            firstName: auth.first_name || '',
            lastName: auth.last_name || '',
            email: auth.email || '',
            phone: auth.phone || '',
            address: auth.address || '',
            city: auth.city || '',
            state: auth.department || '',
            note: '',
        });
        setSelectedDepartment(auth.department || '');
        setSelectedCity(auth.city || '');
    }

    axios.get(`/city/list`)
        .then(({ data }) => {
            setDepartments(Object.keys(data.rows));
            setCities(data.rows);
        })
        .catch(console.error);
}, [auth]);


const handleDepartmentChange = ({ target: { value } }) => {
    setSelectedDepartment(value);
    setSelectedCity('');
    setFormData(prev => ({ ...prev, state: value, city: '' }));
};

const handleCityChange = ({ target: { value } }) => {
    setSelectedCity(value);
    setFormData(prev => ({ ...prev, city: value }));
};


    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData({
            ...formData,
            [name]: value,
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        const resolvedUserId = auth.role === 'admin' ? auth.id : auth.user_id;

        const orderData = {
            user_id: resolvedUserId,
            client_id: auth.id,
            customer_user: `${formData.firstName} ${formData.lastName}`,
            billing_id: auth.id,
            billing_first_name: formData.firstName,
            billing_last_name: formData.lastName,
            billing_email: formData.email,
            billing_phone: formData.phone,
            billing_address_1: formData.address,
            billing_address_2: '',
            billing_city_id: null,
            billing_city: formData.city,
            billing_format_city: formData.city,
            billing_state: formData.state,
            billing_country: 'Colombia',
            order_total: totalPrice.toFixed(2),
            shipping_total: 0,
            note: formData.note,
            customer_ip_address: '',

            order_items: cart.map(item => {
                const price = item.variant.price;
                const compareAt = item.variant.compare_at_price || price;
                const unitary = compareAt / 1.19;
                const discountValue = compareAt - price;
                const discountPercentage = discountValue > 0 ? (discountValue / compareAt) * 100 : 0;
                const lineTotal = price * item.quantity;
                const gross = unitary * item.quantity;
                const tax = gross * 0.19;

                return {
                    product_id: item.productId,
                    sku: item.variant.sku,
                    item_name: item.variant.title,
                    qty: item.quantity,
                    option: item.variant.title === "Default Title" ? null : item.variant.title,

                    unitary_price_1: unitary,
                    unitary_price_tax_1: compareAt,
                    unitary_price_2: unitary,
                    unitary_price_tax_2: compareAt,

                    discounted_percentage: discountPercentage,
                    discounted_value_1: discountValue * item.quantity,
                    discounted_value_2: discountValue,
                    base_price_2: price,

                    tax_percentage: 19,
                    tax: tax,

                    line_total_1: gross - (discountValue * item.quantity),
                    line_total_2: lineTotal,

                    cupon_produc_value: null,
                    cupon_servic_value: null,
                    branch_id: null,
                    branch_name: null,
                };
            })
        };

        console.log('📦 JSON enviado:', JSON.stringify(orderData, null, 2));

        // Aquí podrías hacer un fetch o axios.post para enviar orderData a tu API

        const response = await axios.post('order/create/toppo', orderData);
        simpleAlert(
            'Correcto',
            'success',
            'Orden creada correctamente',
        );

        //clearCart();

        navigate('/dashboard/orders');

    };

    return (
        <Form onSubmit={handleSubmit}>
            <Form.Group controlId="formFirstName">
                <Form.Label>Nombre</Form.Label>
                <Form.Control
                    type="text"
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleChange}
                    required
                />
            </Form.Group>

            <Form.Group controlId="formLastName">
                <Form.Label>Apellido</Form.Label>
                <Form.Control
                    type="text"
                    name="lastName"
                    value={formData.lastName}
                    onChange={handleChange}
                    required
                />
            </Form.Group>

            <Form.Group controlId="formEmail">
                <Form.Label>Email</Form.Label>
                <Form.Control
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                />
            </Form.Group>

            <Form.Group controlId="formPhone">
    <Form.Label>Teléfono</Form.Label>
    <Form.Control
        type="text"
        name="phone"
        value={formData.phone}
        onChange={handleChange}
        required
    />
</Form.Group>

<Form.Group controlId="formAddress">
    <Form.Label>Dirección</Form.Label>
    <Form.Control
        type="text"
        name="address"
        value={formData.address}
        onChange={handleChange}
        required
    />
</Form.Group>

<Form.Group controlId="formDepartment">
    <Form.Label>Departamento</Form.Label>
    <Form.Select
        value={selectedDepartment}
        onChange={handleDepartmentChange}
        required
    >
        <option value="">Seleccione un departamento</option>
        {departments.map((dep, index) => (
            <option key={index} value={dep}>{dep}</option>
        ))}
    </Form.Select>
</Form.Group>

<Form.Group controlId="formCity">
    <Form.Label>Ciudad</Form.Label>
    <Form.Select
        value={selectedCity}
        onChange={handleCityChange}
        disabled={!selectedDepartment}
        required
    >
        <option value="">Seleccione una ciudad</option>
        {selectedDepartment && cities[selectedDepartment]?.map((city, index) => (
            <option key={index} value={city.city}>{city.city}</option>
        ))}
    </Form.Select>
</Form.Group>


            <Button variant="primary w-100" type="submit" className='mt-4'>
                Finalizar Compra
            </Button>
        </Form>
    );
};

export default CartForm;
