import React from 'react';
import { createRoot } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './estilos.css';
import App from './App.jsx';

// Login directo contra el User Pool saes-usuarios (App Client saes-portal-web, SRP).
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID,
      loginWith: { username: true },
    },
  },
});
I18n.putVocabularies(translations);
I18n.putVocabulariesForLanguage('es', { 'Show password': 'Mostrar contraseña', 'Hide password': 'Ocultar contraseña' });
I18n.setLanguage('es');

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
