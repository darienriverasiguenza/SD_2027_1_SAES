// Eventos de GC-6 para los demás GC: se publican en SNS (tema Gc6EventosTopic) y cada GC
// interesado los recibe en su propia cola SQS. Hoy los usa GC-2 para avisar al alumno.
// Sin GC6_TOPIC_ARN (pruebas, servidor local) no se publica nada.
// shortcut: aviso "best effort": si SNS falla se registra y la publicación de resultados sigue;
// si un evento debe llegar siempre, guardarlo antes en una tabla (outbox, como GC-4).
import { randomUUID } from 'node:crypto';

let cliente;
export async function publicarEvento(tipo, datos) {
  const tema = process.env.GC6_TOPIC_ARN;
  if (!tema) return;
  try {
    const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns'); // viene en el runtime de Lambda
    cliente ??= new SNSClient({});
    const mensaje = { version: 1, idEvento: randomUUID(), origen: 'GC-6', tipo, ...datos };
    await cliente.send(new PublishCommand({ TopicArn: tema, Message: JSON.stringify(mensaje) }));
  } catch (e) {
    console.error(JSON.stringify({ nivel: 'error', evento: tipo, mensaje: e.message }));
  }
}
