import { defineBackend } from '@aws-amplify/backend';
import { Aspects, CfnResource, type IAspect, Stack } from 'aws-cdk-lib';
import { Policy, PolicyStatement } from 'aws-cdk-lib/aws-iam';
import type { Function as LambdaFunction } from 'aws-cdk-lib/aws-lambda';
import type { IConstruct } from 'constructs';
import { postConfirmation } from './auth/post-confirmation/resource';
import { auth } from './auth/resource';
import { DEFAULT_GROUP, PHOTO_PREFIX, REST_API_NAME } from './constants';
import { Monitoring } from './custom/monitoring';
import { PhotoRestApi } from './custom/rest-api';
import { data } from './data/resource';
import { photoApi } from './functions/photo-api/resource';
import { storage } from './storage/resource';

/**
 * Stack layout (no circular references):
 *   auth (user pool, groups, post-confirmation trigger)
 *   data (AppSync GraphQL) ............ -> auth
 *   storage (S3) ...................... -> auth
 *   function (photo-api Lambda) ....... -> storage
 *   rest-api (API Gateway) ............ -> function, auth
 *   monitoring (CloudWatch, SNS) ...... -> everything above
 */
const backend = defineBackend({
  auth,
  data,
  storage,
  postConfirmation,
  photoApi,
});

// ---------------------------------------------------------------------------
// New AWS accounts on the free plan cap Lambda memory at 512 MB. Amplify's data
// construct deploys an internal BucketDeployment Lambda with 1536 MB, which
// such accounts reject ("MemorySize ... must be less than or equal to 512").
// Clamp every Lambda in the backend so the deploy works on any account.
// ---------------------------------------------------------------------------
const MAX_LAMBDA_MEMORY_MB = 512;

class CapLambdaMemory implements IAspect {
  visit(node: IConstruct): void {
    if (!(node instanceof CfnResource) || node.cfnResourceType !== 'AWS::Lambda::Function') {
      return;
    }
    const memorySize = (node as CfnResource & { memorySize?: unknown }).memorySize;
    if (typeof memorySize === 'number' && memorySize > MAX_LAMBDA_MEMORY_MB) {
      node.addPropertyOverride('MemorySize', MAX_LAMBDA_MEMORY_MB);
    }
  }
}
Aspects.of(backend.stack).add(new CapLambdaMemory());

const bucket = backend.storage.resources.bucket;
const photoApiLambda = backend.photoApi.resources.lambda as LambdaFunction;
const postConfirmationLambda = backend.postConfirmation.resources.lambda as LambdaFunction;

// ---------------------------------------------------------------------------
// Storage: members of the Users group assume that group's IAM role (not the
// generic authenticated role), so give the group role write/delete access to
// the caller's own folder: photos/<their identity id>/*
// ---------------------------------------------------------------------------
const ownFolderPolicy = new Policy(Stack.of(bucket), 'UsersGroupOwnPhotosPolicy', {
  statements: [
    new PolicyStatement({
      actions: ['s3:PutObject', 's3:DeleteObject'],
      resources: [`${bucket.bucketArn}/${PHOTO_PREFIX}\${cognito-identity.amazonaws.com:sub}/*`],
    }),
  ],
});
backend.auth.resources.groups[DEFAULT_GROUP].role.attachInlinePolicy(ownFolderPolicy);

// ---------------------------------------------------------------------------
// REST API: API Gateway -> photo-api Lambda, protected by a Cognito authorizer
// ---------------------------------------------------------------------------
bucket.grantRead(photoApiLambda, `${PHOTO_PREFIX}*`);
backend.photoApi.addEnvironment('BUCKET_NAME', bucket.bucketName);

const restApi = new PhotoRestApi(backend.createStack('rest-api'), 'PhotoRestApi', {
  restApiName: REST_API_NAME,
  handler: photoApiLambda,
  userPool: backend.auth.resources.userPool,
});

// ---------------------------------------------------------------------------
// Monitoring: CloudWatch dashboard + alarms -> SNS
// ---------------------------------------------------------------------------
const namespace = String(backend.stack.node.tryGetContext('amplify-backend-namespace') ?? 'local');
const backendName = String(backend.stack.node.tryGetContext('amplify-backend-name') ?? 'sandbox');
const dashboardName = [...new Set(['shutterbox', namespace, backendName])]
  .join('-')
  .replace(/[^A-Za-z0-9_-]/g, '-')
  .slice(0, 255);

const monitoring = new Monitoring(backend.createStack('monitoring'), 'Monitoring', {
  dashboardName,
  photoApiFunction: photoApiLambda,
  postConfirmationFunction: postConfirmationLambda,
  restApi: restApi.api,
  graphqlApiId: backend.data.resources.graphqlApi.apiId,
  userPoolId: backend.auth.resources.userPool.userPoolId,
  userPoolClientId: backend.auth.resources.userPoolClient.userPoolClientId,
  bucketName: bucket.bucketName,
  alarmEmail: process.env.ALARM_EMAIL,
});

// ---------------------------------------------------------------------------
// Extra values for amplify_outputs.json (read by the frontend)
// ---------------------------------------------------------------------------
backend.addOutput({
  custom: {
    API: {
      [REST_API_NAME]: {
        endpoint: restApi.api.url,
        region: Stack.of(restApi.api).region,
        apiName: REST_API_NAME,
      },
    },
    monitoring: {
      dashboardName,
      dashboardUrl: monitoring.dashboardUrl(),
      alarmTopicArn: monitoring.alarmTopic.topicArn,
    },
  },
});
