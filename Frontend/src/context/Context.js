import React, { useState, useEffect } from "react";
import axios from '../config/axios';

const Context = React.createContext([{}, () => { }]);

const Provider = props => {
    const initialAuthState = JSON.parse(localStorage.getItem('auth')) || {
        user_id: '',
        first_name: '',
        last_name: '',
        email: '',
        role: '',
        token: '',
        image_url: '',
        auth: false,
    };

    const [auth, saveAuth] = useState(initialAuthState);

    useEffect(() => {
        if (auth && auth.auth) {
            localStorage.setItem("auth", JSON.stringify(auth));
        }
    }, [auth]);

    return (
        <Context.Provider value={[auth, saveAuth]}>
            {props.children}
        </Context.Provider>
    )
}

export { Context, Provider }