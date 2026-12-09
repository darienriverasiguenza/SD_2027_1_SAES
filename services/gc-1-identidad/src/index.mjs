// Lambda GC-1 · Identidad y acceso (Handler: src/index.handler).
// Conecta las rutas con Cognito y DynamoDB. El runtime nodejs24.x ya trae
// el AWS SDK v3, por eso no hay dependencias en package.json.

import {
  CognitoIdentityProviderClient,
  AdminCreateUserCommand,
  AdminAddUserToGroupCommand,
  AdminDeleteUserCommand,
  ListUsersInGroupCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { atender } from './rutas.mjs';

const { USER_POOL_ID, TABLA_CONTADORES } = process.env;
const cognito = new CognitoIdentityProviderClient({});
const dynamo = new DynamoDBClient({});

const servicios = {
  crearCuenta: ({ numeroCuenta, contrasenaTemporal, nombre, apellidos }) =>
    cognito.send(new AdminCreateUserCommand({
      UserPoolId: USER_POOL_ID,
      Username: numeroCuenta,
      TemporaryPassword: contrasenaTemporal,
      // El usuario aun no tiene correo: el admin entrega los datos en persona.
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        { Name: 'given_name', Value: nombre },
        { Name: 'family_name', Value: apellidos },
      ],
    })),

  agregarAGrupo: (numeroCuenta, grupo) =>
    cognito.send(new AdminAddUserToGroupCommand({
      UserPoolId: USER_POOL_ID, Username: numeroCuenta, GroupName: grupo,
    })),

  borrarCuenta: (numeroCuenta) =>
    cognito.send(new AdminDeleteUserCommand({ UserPoolId: USER_POOL_ID, Username: numeroCuenta })),

  listarGrupo: (grupo, siguiente) =>
    cognito.send(new ListUsersInGroupCommand({
      UserPoolId: USER_POOL_ID, GroupName: grupo, Limit: 50, NextToken: siguiente || undefined,
    })),

  // "ADD" de DynamoDB es atomico: dos administradores a la vez nunca reciben el mismo numero.
  siguienteConsecutivo: async (clave) => {
    const r = await dynamo.send(new UpdateItemCommand({
      TableName: TABLA_CONTADORES,
      Key: { pk: { S: clave } },
      UpdateExpression: 'ADD consecutivo :uno',
      ExpressionAttributeValues: { ':uno': { N: '1' } },
      ReturnValues: 'UPDATED_NEW',
    }));
    return Number(r.Attributes.consecutivo.N);
  },
};

export const handler = (event) => atender(event, servicios);
