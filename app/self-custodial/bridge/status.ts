import {
  getSparkStatus as breezGetSparkStatus,
  GetSparkStatusRequest,
  type SparkStatus,
} from '@breeztech/breez-sdk-spark-react-native';

export const getSparkStatus = (signal?: AbortSignal): Promise<SparkStatus> =>
  breezGetSparkStatus(GetSparkStatusRequest.create({}), signal ? { signal } : undefined);
