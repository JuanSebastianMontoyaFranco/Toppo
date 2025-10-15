const db = require('../models');
const { Op } = require('sequelize');


exports.list = async (req, res, next) => {
    const { user_id } = req.params;

    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 100;
        const search = req.query.search || '';

        const offset = (page - 1) * limit;

        const searchCondition = search ? {
            [Op.or]: [
                { billing_email: { [Op.like]: `%${search}%` } },
                { billing_first_name: { [Op.like]: `%${search}%` } },
                { billing_last_name: { [Op.like]: `%${search}%` } }
            ]
        } : {};

        const whereCondition = {
            user_id: user_id,
            role: 'seller',
            ...searchCondition
        };

        // Buscar clientes
        const clients = await db.client.findAll({
            limit: limit,
            offset: offset,
            where: whereCondition,
            client: [['createdAt', 'DESC']],
        });

        // Contar el total de registros sin `findAndCountAll`
        const totalClients = await db.client.count({
            where: whereCondition,
        });

        if (clients.length > 0) {
            res.status(200).json({
                rows: clients,
                total: totalClients
            });
        } else {
            res.status(200).send({
                rows: [],
                total: 0,
                message: 'Aún no has agregado clientes.'
            });
        }
    } catch (error) {
        console.error('Error en la consulta de clientes:', error);
        return res.status(500).json({
            error: '¡Error en el servidor!',
            message: error.message
        });
    }
};

exports.create = async (req, res) => {
    const {
        billing_email,
        billing_first_name,
        billing_last_name,
        billing_phone,
        billing_address_1,
        billing_city,
        billing_state,
        billing_id,
        price_list_id,
        user_id
    } = req.body;

    if (!billing_email || !billing_first_name || !billing_last_name || !user_id) {
        return res.status(400).json({ message: 'Faltan campos requeridos.' });
    }

    try {
        // Verificar si ya existe un cliente con el mismo correo
        const existing = await db.client.findOne({
            where: {
                billing_email,
                user_id,
                role: 'seller'
            }
        });

        if (existing) {
            return res.status(409).json({ message: 'Ya existe un seller con este correo electrónico.' });
        }

        const newSeller = await db.client.create({
            billing_email,
            billing_first_name,
            billing_last_name,
            billing_phone,
            billing_address_1,
            billing_city,
            billing_state,
            billing_id,
            price_list_id,
            user_id,
            role: 'seller',
            confirmed: true // opcional
        });

        return res.status(201).json({
            message: 'Seller creado exitosamente.',
            data: newSeller
        });
    } catch (error) {
        console.error('Error al crear el seller:', error);
        return res.status(500).json({
            message: 'Error al crear el seller.',
            error: error.message
        });
    }
};
