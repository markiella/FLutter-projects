import { http } from './client.ts';
import { createServices } from './services.ts';

export const services = createServices(http);
