import { Amplify } from 'aws-amplify';
import outputs from '../amplify_outputs.json';

interface RestApiOutput {
  endpoint: string;
  region: string;
  apiName: string;
}

export interface CustomOutputs {
  API?: Record<string, RestApiOutput>;
  monitoring?: {
    dashboardName?: string;
    dashboardUrl?: string;
    alarmTopicArn?: string;
  };
}

/** Values added with backend.addOutput({ custom }) in amplify/backend.ts. */
export const customOutputs: CustomOutputs =
  (outputs as unknown as { custom?: CustomOutputs }).custom ?? {};

Amplify.configure(outputs);

// The REST API is a custom CDK resource, so register it explicitly.
const config = Amplify.getConfig();
Amplify.configure({
  ...config,
  API: {
    ...config.API,
    REST: customOutputs.API ?? {},
  },
});
