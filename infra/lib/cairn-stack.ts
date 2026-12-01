import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as patterns from "aws-cdk-lib/aws-ecs-patterns";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as secrets from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";
import * as path from "node:path";

type Props = cdk.StackProps & {
  /** ACM certificate ARN. Without it the load balancer serves plain HTTP, which is only OK for a trial. */
  certificateArn?: string;
};

/**
 * Cairn on AWS: Fargate service behind an Application Load Balancer, Postgres 16 on RDS (pgvector is
 * available as an RDS extension), credentials in Secrets Manager. The app creates its own tables and
 * the `app_user` role on first boot, so the RDS master user is used for that.
 */
export class CairnStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props = {}) {
    super(scope, id, props);

    const vpc = new ec2.Vpc(this, "Vpc", { maxAzs: 2, natGateways: 1 });

    const db = new rds.DatabaseInstance(this, "Db", {
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_16 }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      databaseName: "cairn",
      credentials: rds.Credentials.fromGeneratedSecret("cairn_admin"),
      allocatedStorage: 20,
      storageEncrypted: true,
      backupRetention: cdk.Duration.days(7),
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const authSecret = new secrets.Secret(this, "AuthSecret", {
      generateSecretString: { passwordLength: 48, excludePunctuation: true },
    });

    const service = new patterns.ApplicationLoadBalancedFargateService(this, "Service", {
      vpc,
      cpu: 512,
      memoryLimitMiB: 1024,
      desiredCount: 2,
      minHealthyPercent: 100,
      publicLoadBalancer: true,
      protocol: props.certificateArn ? elbv2.ApplicationProtocol.HTTPS : elbv2.ApplicationProtocol.HTTP,
      certificate: props.certificateArn ? acm.Certificate.fromCertificateArn(this, "Cert", props.certificateArn) : undefined,
      redirectHTTP: Boolean(props.certificateArn),
      circuitBreaker: { rollback: true },
      taskImageOptions: {
        image: ecs.ContainerImage.fromAsset(path.join(__dirname, "..", "..")),
        containerPort: 3000,
        logDriver: ecs.LogDrivers.awsLogs({ streamPrefix: "cairn", logRetention: logs.RetentionDays.ONE_MONTH }),
        environment: {
          NODE_ENV: "production",
          AUTH_TRUST_HOST: "true",
          DB_HOST: db.dbInstanceEndpointAddress,
          DB_PORT: db.dbInstanceEndpointPort,
          DB_NAME: "cairn",
        },
        secrets: {
          DB_USER: ecs.Secret.fromSecretsManager(db.secret!, "username"),
          DB_PASSWORD: ecs.Secret.fromSecretsManager(db.secret!, "password"),
          AUTH_SECRET: ecs.Secret.fromSecretsManager(authSecret),
        },
      },
    });

    service.targetGroup.configureHealthCheck({ path: "/api/health", healthyHttpCodes: "200" });
    db.connections.allowDefaultPortFrom(service.service, "App to Postgres");

    new cdk.CfnOutput(this, "Url", { value: `${props.certificateArn ? "https" : "http"}://${service.loadBalancer.loadBalancerDnsName}` });
  }
}
