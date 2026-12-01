import * as cdk from "aws-cdk-lib";
import { CairnStack } from "../lib/cairn-stack";

const app = new cdk.App();
new CairnStack(app, "CairnStack", {
  // Region/account come from your AWS credentials at deploy time. Synthesising needs neither.
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? "eu-west-1" },
  certificateArn: app.node.tryGetContext("certificateArn"),
});
