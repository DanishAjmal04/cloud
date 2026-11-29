import { Duration, Stack } from 'aws-cdk-lib';
import type { RestApi } from 'aws-cdk-lib/aws-apigateway';
import {
  Alarm,
  ComparisonOperator,
  Dashboard,
  GraphWidget,
  LogQueryVisualizationType,
  LogQueryWidget,
  MathExpression,
  Metric,
  SingleValueWidget,
  TextWidget,
  TreatMissingData,
} from 'aws-cdk-lib/aws-cloudwatch';
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions';
import type { Function as LambdaFunction } from 'aws-cdk-lib/aws-lambda';
import { Topic } from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

export interface MonitoringProps {
  dashboardName: string;
  photoApiFunction: LambdaFunction;
  postConfirmationFunction: LambdaFunction;
  restApi: RestApi;
  graphqlApiId: string;
  userPoolId: string;
  userPoolClientId: string;
  bucketName: string;
  /** Optional address subscribed to the alarm topic (confirm the email from AWS). */
  alarmEmail?: string;
}

const FIVE_MINUTES = Duration.minutes(5);

/**
 * CloudWatch monitoring: one dashboard covering every serverless piece of the
 * app, plus alarms (published to an SNS topic) for Lambda errors and API 5XXs.
 */
export class Monitoring extends Construct {
  readonly dashboard: Dashboard;
  readonly alarmTopic: Topic;
  readonly alarms: Alarm[] = [];

  constructor(scope: Construct, id: string, props: MonitoringProps) {
    super(scope, id);
    const region = Stack.of(this).region;

    this.alarmTopic = new Topic(this, 'AlarmTopic', {
      displayName: 'Shutterbox alarms',
    });
    if (props.alarmEmail) {
      this.alarmTopic.addSubscription(new EmailSubscription(props.alarmEmail));
    }

    const lambdas = [
      { label: 'photo-api', fn: props.photoApiFunction },
      { label: 'post-confirmation', fn: props.postConfirmationFunction },
    ];

    // ---- Metrics -----------------------------------------------------------
    const appSync = (metricName: string, statistic = 'Sum') =>
      new Metric({
        namespace: 'AWS/AppSync',
        metricName,
        dimensionsMap: { GraphQLAPIId: props.graphqlApiId },
        statistic,
        period: FIVE_MINUTES,
      });

    const cognito = (metricName: string, identityProvider?: string) =>
      new Metric({
        namespace: 'AWS/Cognito',
        metricName,
        dimensionsMap: {
          UserPool: props.userPoolId,
          UserPoolClient: props.userPoolClientId,
          ...(identityProvider ? { IdentityProvider: identityProvider } : {}),
        },
        statistic: 'Sum',
        period: FIVE_MINUTES,
      });

    const s3Daily = (metricName: string, storageType: string) =>
      new Metric({
        namespace: 'AWS/S3',
        metricName,
        dimensionsMap: { BucketName: props.bucketName, StorageType: storageType },
        statistic: 'Average',
        period: Duration.days(1),
      });

    const apiErrorRate = new MathExpression({
      expression: 'IF(requests > 0, 100 * (errors5xx / requests), 0)',
      usingMetrics: {
        requests: props.restApi.metricCount({ period: FIVE_MINUTES }),
        errors5xx: props.restApi.metricServerError({ period: FIVE_MINUTES }),
      },
      label: 'REST 5XX %',
      period: FIVE_MINUTES,
    });

    // ---- Alarms ------------------------------------------------------------
    const addAlarm = (alarm: Alarm) => {
      alarm.addAlarmAction(new SnsAction(this.alarmTopic));
      alarm.addOkAction(new SnsAction(this.alarmTopic));
      this.alarms.push(alarm);
      return alarm;
    };

    for (const { label, fn } of lambdas) {
      addAlarm(
        new Alarm(this, `${label}-errors`, {
          alarmDescription: `Lambda ${label} reported one or more errors in 5 minutes`,
          metric: fn.metricErrors({ period: FIVE_MINUTES, statistic: 'Sum' }),
          threshold: 1,
          evaluationPeriods: 1,
          comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
          treatMissingData: TreatMissingData.NOT_BREACHING,
        }),
      );
    }

    addAlarm(
      new Alarm(this, 'rest-api-5xx', {
        alarmDescription: 'REST API returned 5XX responses in the last 5 minutes',
        metric: props.restApi.metricServerError({ period: FIVE_MINUTES, statistic: 'Sum' }),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      }),
    );

    addAlarm(
      new Alarm(this, 'graphql-5xx', {
        alarmDescription: 'AppSync GraphQL API returned 5XX errors in the last 5 minutes',
        metric: appSync('5XXError'),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: TreatMissingData.NOT_BREACHING,
      }),
    );

    // ---- Dashboard -----------------------------------------------------------
    this.dashboard = new Dashboard(this, 'Dashboard', {
      dashboardName: props.dashboardName,
      defaultInterval: Duration.hours(3),
    });

    this.dashboard.addWidgets(
      new TextWidget({
        markdown: [
          '# Shutterbox monitoring',
          'Lambda, API Gateway (REST), AppSync (GraphQL), Cognito and S3 metrics for this deployment.',
          'Alarms publish to the SNS topic `Shutterbox alarms`. Use **Admin > Simulate Lambda error** in the app to trigger the `photo-api-errors` alarm.',
        ].join('\n\n'),
        width: 24,
        height: 3,
      }),
    );

    this.dashboard.addWidgets(
      new SingleValueWidget({
        title: 'Last 3h at a glance',
        width: 24,
        height: 4,
        setPeriodToTimeRange: true,
        metrics: [
          props.restApi.metricCount({ label: 'REST requests', statistic: 'Sum' }),
          appSync('Latency', 'SampleCount').with({ label: 'GraphQL requests' }),
          cognito('SignInSuccesses').with({ label: 'Sign-ins' }),
          cognito('FederationSuccesses', 'Google').with({ label: 'Google sign-ins' }),
          props.photoApiFunction.metricErrors({ label: 'photo-api errors', statistic: 'Sum' }),
        ],
      }),
    );

    this.dashboard.addWidgets(
      new GraphWidget({
        title: 'Lambda invocations',
        width: 8,
        left: lambdas.map(({ label, fn }) =>
          fn.metricInvocations({ label, period: FIVE_MINUTES, statistic: 'Sum' }),
        ),
      }),
      new GraphWidget({
        title: 'Lambda errors & throttles',
        width: 8,
        left: lambdas.flatMap(({ label, fn }) => [
          fn.metricErrors({ label: `${label} errors`, period: FIVE_MINUTES, statistic: 'Sum' }),
          fn.metricThrottles({
            label: `${label} throttles`,
            period: FIVE_MINUTES,
            statistic: 'Sum',
          }),
        ]),
      }),
      new GraphWidget({
        title: 'Lambda duration p90 (ms)',
        width: 8,
        left: lambdas.map(({ label, fn }) =>
          fn.metricDuration({ label, period: FIVE_MINUTES, statistic: 'p90' }),
        ),
      }),
    );

    this.dashboard.addWidgets(
      new GraphWidget({
        title: 'REST API requests & errors',
        width: 8,
        left: [
          props.restApi.metricCount({ label: 'Requests', period: FIVE_MINUTES, statistic: 'Sum' }),
          props.restApi.metricClientError({ label: '4XX', period: FIVE_MINUTES, statistic: 'Sum' }),
          props.restApi.metricServerError({ label: '5XX', period: FIVE_MINUTES, statistic: 'Sum' }),
        ],
        right: [apiErrorRate],
      }),
      new GraphWidget({
        title: 'REST API latency (ms)',
        width: 8,
        left: [
          props.restApi.metricLatency({ label: 'p50', period: FIVE_MINUTES, statistic: 'p50' }),
          props.restApi.metricLatency({ label: 'p90', period: FIVE_MINUTES, statistic: 'p90' }),
        ],
      }),
      new GraphWidget({
        title: 'GraphQL (AppSync) errors & latency',
        width: 8,
        left: [
          appSync('4XXError').with({ label: '4XX' }),
          appSync('5XXError').with({ label: '5XX' }),
        ],
        right: [appSync('Latency', 'p90').with({ label: 'Latency p90 (ms)' })],
      }),
    );

    this.dashboard.addWidgets(
      new GraphWidget({
        title: 'Cognito sign-ins',
        width: 12,
        left: [
          cognito('SignInSuccesses').with({ label: 'Sign-in successes' }),
          cognito('FederationSuccesses', 'Google').with({ label: 'Google federation successes' }),
          cognito('SignUpSuccesses').with({ label: 'Sign-up successes' }),
        ],
      }),
      new GraphWidget({
        title: 'S3 photo bucket (daily)',
        width: 12,
        left: [s3Daily('NumberOfObjects', 'AllStorageTypes').with({ label: 'Objects' })],
        right: [s3Daily('BucketSizeBytes', 'StandardStorage').with({ label: 'Size (bytes)' })],
      }),
    );

    this.dashboard.addWidgets(
      new LogQueryWidget({
        title: 'Recent REST API requests (photo-api logs)',
        width: 12,
        height: 6,
        logGroupNames: [props.photoApiFunction.logGroup.logGroupName],
        view: LogQueryVisualizationType.TABLE,
        queryLines: [
          'fields @timestamp, @message',
          'filter @message like /"event":"request"/ or @message like /simulated-error/',
          'sort @timestamp desc',
          'limit 25',
        ],
      }),
      new LogQueryWidget({
        title: 'New users added to the default group (post-confirmation logs)',
        width: 12,
        height: 6,
        logGroupNames: [props.postConfirmationFunction.logGroup.logGroupName],
        view: LogQueryVisualizationType.TABLE,
        queryLines: [
          'fields @timestamp, @message',
          'filter @message like /user-added-to-group/ or @message like /add-user-to-group-failed/',
          'sort @timestamp desc',
          'limit 25',
        ],
      }),
    );

    this.dashboard.addWidgets(
      new TextWidget({
        markdown: `Alarms: ${this.alarms.length} configured. Open **CloudWatch > Alarms** in ${region} to see their state.`,
        width: 24,
        height: 1,
      }),
    );
  }

  dashboardUrl(): string {
    const region = Stack.of(this).region;
    return `https://${region}.console.aws.amazon.com/cloudwatch/home?region=${region}#dashboards/dashboard/${this.dashboard.dashboardName}`;
  }
}
