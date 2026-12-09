// Lambda GC-1 · Identidad y acceso (Handler: src/index.handler).
// Conecta las rutas con Cognito. El runtime nodejs24.x ya trae el AWS SDK v3,
// por eso no hay dependencias en package.json.
//
// InitiateAuth, RespondToAuthChallenge, ForgotPassword y ConfirmForgotPassword son
// APIs publicas de Cognito (se autorizan con el App Client), asi que la Lambda
// no necesita permisos IAM sobre el User Pool.

import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  ForgotPasswordCommand,
  ConfirmForgotPasswordCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { atender } from './rutas.mjs';

const { USER_POOL_CLIENT_ID: ClientId } = process.env;
const cognito = new CognitoIdentityProviderClient({});

const servicios = {
  iniciarSesion: (numeroCuenta, contrasena) =>
    cognito.send(new InitiateAuthCommand({
      ClientId,
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: numeroCuenta, PASSWORD: contrasena },
    })),

  nuevaContrasena: (numeroCuenta, contrasenaNueva, sesion) =>
    cognito.send(new RespondToAuthChallengeCommand({
      ClientId,
      ChallengeName: 'NEW_PASSWORD_REQUIRED',
      Session: sesion,
      ChallengeResponses: { USERNAME: numeroCuenta, NEW_PASSWORD: contrasenaNueva },
    })),

  olvideContrasena: (numeroCuenta) =>
    cognito.send(new ForgotPasswordCommand({ ClientId, Username: numeroCuenta })),

  confirmarRecuperacion: (numeroCuenta, codigo, contrasenaNueva) =>
    cognito.send(new ConfirmForgotPasswordCommand({
      ClientId, Username: numeroCuenta, ConfirmationCode: codigo, Password: contrasenaNueva,
    })),
};

export const handler = (event) => atender(event, servicios);
