import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { receive } from './core.mjs';
const client = new SQSClient({});
export const handler = (e) =>
  receive(e, async (body) => {
    const out = await client.send(
      new SendMessageCommand({ QueueUrl: process.env.QUEUE_URL, MessageBody: body }),
    );
    return out.MessageId;
  });
