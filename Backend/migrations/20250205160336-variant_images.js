'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('variant_images', {
      id: {
        allowNull: false,
        unique: true,
        primaryKey: true,
        type: Sequelize.BIGINT,
        autoIncrement: true,
      },
      variant_id: {
        allowNull: false,
        type: Sequelize.BIGINT,
        references: {
          model: 'variants',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      image_url: {
        type: Sequelize.STRING,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },
  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('variant_images');
  }
};
