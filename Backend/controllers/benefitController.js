const db = require('../models');

exports.list = async (req, res, next) => {
    const { user_id } = req.params;

    try {
        const benefits = await db.benefit.findAll({
            where: { user_id }
        });

        res.status(200).json({
            rows: benefits,
            total: benefits.length
        });

    } catch (error) {
        console.error('Error en la consulta de beneficios:', error);
        return res.status(500).json({
            error: '¡Error en el servidor!',
            message: error.message
        });
    }
};
