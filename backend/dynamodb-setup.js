/******************************************************
 * dynamodb-setup.js
 * LocaInsight DynamoDB Table Setup Script
 * 
 * Run this script to create the DynamoDB cache table
 * Usage: node dynamodb-setup.js
 ******************************************************/

require("dotenv").config();

const { DynamoDBClient, CreateTableCommand, DescribeTableCommand } = require("@aws-sdk/client-dynamodb");

const DYNAMODB_TABLE = process.env.DYNAMODB_CACHE_TABLE || "LocaInsightCache";

const client = new DynamoDBClient({
  region: process.env.AWS_REGION || "us-east-1",
  ...(process.env.DYNAMODB_ENDPOINT && {
    endpoint: process.env.DYNAMODB_ENDPOINT,
  }),
});

const tableParams = {
  TableName: DYNAMODB_TABLE,
  KeySchema: [
    { AttributeName: "cacheKey", KeyType: "HASH" }, // Partition key
  ],
  AttributeDefinitions: [
    { AttributeName: "cacheKey", AttributeType: "S" }, // String
  ],
  BillingMode: "PAY_PER_REQUEST", // On-demand pricing (cost-effective for caching)
  // Enable TTL for automatic cache expiration
  TimeToLiveSpecification: {
    AttributeName: "ttl",
    Enabled: true,
  },
};

async function checkTableExists() {
  try {
    await client.send(new DescribeTableCommand({ TableName: DYNAMODB_TABLE }));
    return true;
  } catch (error) {
    if (error.name === "ResourceNotFoundException") {
      return false;
    }
    throw error;
  }
}

async function createTable() {
  console.log(`Creating DynamoDB table: ${DYNAMODB_TABLE}`);
  console.log(`Region: ${process.env.AWS_REGION || "us-east-1"}`);
  
  if (process.env.DYNAMODB_ENDPOINT) {
    console.log(`Endpoint: ${process.env.DYNAMODB_ENDPOINT} (local development)`);
  }

  try {
    // Check if table already exists
    const exists = await checkTableExists();
    if (exists) {
      console.log(`\n✓ Table "${DYNAMODB_TABLE}" already exists.`);
      return;
    }

    // Create the table
    const result = await client.send(new CreateTableCommand(tableParams));
    console.log(`\n✓ Table "${DYNAMODB_TABLE}" created successfully!`);
    console.log(`  Table ARN: ${result.TableDescription.TableArn}`);
    console.log(`  Status: ${result.TableDescription.TableStatus}`);
    
    console.log("\n⚠️  Note: TTL must be enabled separately via AWS Console or CLI:");
    console.log(`   aws dynamodb update-time-to-live --table-name ${DYNAMODB_TABLE} --time-to-live-specification "Enabled=true,AttributeName=ttl"`);
    
  } catch (error) {
    if (error.name === "ResourceInUseException") {
      console.log(`\n✓ Table "${DYNAMODB_TABLE}" already exists.`);
    } else {
      console.error("\n✗ Error creating table:", error.message);
      process.exit(1);
    }
  }
}

async function main() {
  console.log("╔══════════════════════════════════════════════════════╗");
  console.log("║       LocaInsight DynamoDB Cache Table Setup         ║");
  console.log("╚══════════════════════════════════════════════════════╝\n");

  await createTable();

  console.log("\n────────────────────────────────────────────────────────");
  console.log("Next Steps:");
  console.log("1. Set USE_DYNAMODB=true in your .env file");
  console.log("2. Ensure AWS credentials are configured");
  console.log("3. Restart the backend server");
  console.log("────────────────────────────────────────────────────────\n");
}

main();



