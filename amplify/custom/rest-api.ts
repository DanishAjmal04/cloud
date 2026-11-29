import {
  AuthorizationType,
  CognitoUserPoolsAuthorizer,
  Cors,
  LambdaIntegration,
  ResponseType,
  RestApi,
} from 'aws-cdk-lib/aws-apigateway';
import type { IUserPool } from 'aws-cdk-lib/aws-cognito';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface PhotoRestApiProps {
  restApiName: string;
  handler: IFunction;
  userPool: IUserPool;
  stageName?: string;
}

/**
 * REST API (API Gateway + Lambda proxy integration).
 *
 *   GET  /health                  public
 *   GET  /me                      Cognito User Pool token required
 *   GET  /admin/stats             Cognito token + Admins group (checked in Lambda)
 *   POST /admin/simulate-error    Cognito token + Admins group (alarm demo)
 */
export class PhotoRestApi extends Construct {
  readonly api: RestApi;

  constructor(scope: Construct, id: string, props: PhotoRestApiProps) {
    super(scope, id);

    this.api = new RestApi(this, 'Api', {
      restApiName: props.restApiName,
      description: 'Shutterbox REST API (Lambda proxy, Cognito authorizer)',
      deploy: true,
      deployOptions: {
        stageName: props.stageName ?? 'v1',
        throttlingRateLimit: 25,
        throttlingBurstLimit: 50,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: Cors.ALL_ORIGINS,
        allowMethods: ['GET', 'POST', 'OPTIONS'],
        allowHeaders: ['Content-Type', 'Authorization'],
      },
    });

    // Errors produced by API Gateway itself (e.g. 401 from the authorizer) need
    // CORS headers too, otherwise the browser reports them as CORS failures.
    for (const [id, type] of [
      ['Default4xx', ResponseType.DEFAULT_4XX],
      ['Default5xx', ResponseType.DEFAULT_5XX],
    ] as const) {
      this.api.addGatewayResponse(id, {
        type,
        responseHeaders: {
          'Access-Control-Allow-Origin': "'*'",
          'Access-Control-Allow-Headers': "'Content-Type,Authorization'",
        },
      });
    }

    const integration = new LambdaIntegration(props.handler);
    const authorizer = new CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
      cognitoUserPools: [props.userPool],
      identitySource: 'method.request.header.Authorization',
    });
    const cognitoAuth = {
      authorizationType: AuthorizationType.COGNITO,
      authorizer,
    };

    this.api.root.addResource('health').addMethod('GET', integration);
    this.api.root.addResource('me').addMethod('GET', integration, cognitoAuth);

    const admin = this.api.root.addResource('admin');
    admin.addResource('stats').addMethod('GET', integration, cognitoAuth);
    admin.addResource('simulate-error').addMethod('POST', integration, cognitoAuth);
  }
}
