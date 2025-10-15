export const Routes = {
  // Pages
  Landing: { path: "/" },
  Dashboard: { path: "/dashboard" },

  Login: { path: "/login" },

  Clients: { path: "/dashboard/clients" },
  CreateClient: { path: "/dashboard/clients/create" },

  Catalog: { path: "/dashboard/catalog" },
  ProductEdit: { path: "/dashboard/catalog/edit/:product_id" },

  PriceList: { path: "/dashboard/pricelist" },
  CreatePriceList: { path: "/dashboard/pricelist/create" },

  Orders: { path: "/dashboard/orders" },
  EditOrder: { path: "/dashboard/orders/edit/:order_id" },
  Createorder: { path: "/dashboard/orders/create" },

  Credentials: { path: "/dashboard/settings/credentials" },
  Profile: { path: "/dashboard/settings/profile" },
  Records: { path: "/dashboard/settings/records" }
};
