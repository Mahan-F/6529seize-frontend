"use client";

import { useEffect, useMemo, useState } from "react";
import { useReadContracts } from "wagmi";

import {
  getDelegationsFromSuccessfulData,
  type ContractDelegation,
  type ContractReadResult,
} from "../CollectionDelegation.utils";
import type { DelegationCollection } from "../delegation-constants";
import { CONSOLIDATION_USE_CASE } from "../delegation-constants";
import {
  getActiveDelegationsReadParams,
  getConsolidationReadParams,
} from "./collection-delegation-helpers";

const NO_DELEGATIONS: ContractDelegation[] = [];

export interface ActiveConsolidation {
  wallet: string;
  status: "active" | "incomplete" | "unavailable";
}

function getConsolidationStatuses(
  wallets: readonly { readonly wallet: string }[],
  data: readonly ContractReadResult[]
) {
  return wallets.map((walletDelegation, index) => {
    const read = data[index];
    let status: ActiveConsolidation["status"] = "unavailable";

    if (read !== undefined && read.status !== "failure") {
      status = read.result ? "active" : "incomplete";
    }

    return {
      wallet: walletDelegation.wallet,
      status,
    };
  });
}

/**
 * Contract reads for the collection-delegation screen: outgoing/incoming
 * delegations for every use case plus the consolidation status of each
 * consolidation counterparty wallet.
 */
export function useCollectionDelegationReads(options: {
  readonly address: string | undefined;
  readonly isConnected: boolean;
  readonly collection: DelegationCollection;
  /** Poll cadence for the reads: `false` unless a write was just confirmed. */
  readonly refetchInterval: number | false;
}) {
  const { address, isConnected, collection, refetchInterval } = options;

  const [outgoingActiveConsolidations, setOutgoingActiveConsolidations] =
    useState<ActiveConsolidation[]>([]);
  const [incomingActiveConsolidations, setIncomingActiveConsolidations] =
    useState<ActiveConsolidation[]>([]);

  const retrieveOutgoingDelegations = useReadContracts({
    contracts: getActiveDelegationsReadParams(
      address as `0x${string}`,
      collection.contract,
      "retrieveDelegationAddressesTokensIDsandExpiredDates"
    ),
    query: {
      enabled: isConnected,
      refetchInterval,
      refetchOnWindowFocus: true,
    },
  });

  // Derived from `data`, not copied into state: a refetch that returns equal
  // data keeps the same reference, so an effect would not copy it again.
  const loadedOutgoingDelegations = useMemo(
    () =>
      retrieveOutgoingDelegations.data &&
      getDelegationsFromSuccessfulData(retrieveOutgoingDelegations.data),
    [retrieveOutgoingDelegations.data]
  );
  const outgoingDelegations = loadedOutgoingDelegations ?? NO_DELEGATIONS;
  const outgoingDelegationsLoaded = loadedOutgoingDelegations !== undefined;

  const retrieveOutgoingConsolidations = useReadContracts({
    contracts: getConsolidationReadParams(
      address as `0x${string}`,
      collection.contract,
      outgoingDelegations[CONSOLIDATION_USE_CASE.index]
    ),
    query: {
      enabled: isConnected && outgoingDelegations.length > 0,
      refetchInterval,
      refetchOnWindowFocus: true,
    },
  });

  useEffect(() => {
    if (!retrieveOutgoingConsolidations.data) {
      return;
    }

    const consolidationDelegations =
      outgoingDelegations[CONSOLIDATION_USE_CASE.index];

    if (!consolidationDelegations?.wallets.length) {
      setOutgoingActiveConsolidations([]);
      return;
    }

    const activeConsolidations = getConsolidationStatuses(
      consolidationDelegations.wallets,
      retrieveOutgoingConsolidations.data
    );

    setOutgoingActiveConsolidations(activeConsolidations);
  }, [outgoingDelegations, retrieveOutgoingConsolidations.data]);

  const retrieveIncomingDelegations = useReadContracts({
    contracts: getActiveDelegationsReadParams(
      address as `0x${string}`,
      collection.contract,
      "retrieveDelegatorsTokensIDsandExpiredDates"
    ),
    query: {
      enabled: isConnected,
      refetchInterval,
      refetchOnWindowFocus: true,
    },
  });

  const loadedIncomingDelegations = useMemo(
    () =>
      retrieveIncomingDelegations.data &&
      getDelegationsFromSuccessfulData(retrieveIncomingDelegations.data),
    [retrieveIncomingDelegations.data]
  );
  const incomingDelegations = loadedIncomingDelegations ?? NO_DELEGATIONS;
  const incomingDelegationsLoaded = loadedIncomingDelegations !== undefined;

  const retrieveIncomingConsolidations = useReadContracts({
    contracts: getConsolidationReadParams(
      address as `0x${string}`,
      collection.contract,
      incomingDelegations[CONSOLIDATION_USE_CASE.index]
    ),
    query: {
      enabled: isConnected && incomingDelegations.length > 0,
      refetchInterval,
      refetchOnWindowFocus: true,
    },
  });

  useEffect(() => {
    if (!retrieveIncomingConsolidations.data) {
      return;
    }

    const consolidationDelegations =
      incomingDelegations[CONSOLIDATION_USE_CASE.index];

    if (!consolidationDelegations?.wallets.length) {
      setIncomingActiveConsolidations([]);
      return;
    }

    const activeConsolidations = getConsolidationStatuses(
      consolidationDelegations.wallets,
      retrieveIncomingConsolidations.data
    );

    setIncomingActiveConsolidations(activeConsolidations);
  }, [incomingDelegations, retrieveIncomingConsolidations.data]);

  function resetDelegationReads() {
    retrieveOutgoingDelegations.refetch();
    retrieveIncomingDelegations.refetch();
  }

  return {
    outgoingDelegations,
    outgoingDelegationsLoaded,
    outgoingDelegationsError:
      retrieveOutgoingDelegations.data?.some(
        (entry) => entry.status === "failure"
      ) === true ||
      (!outgoingDelegationsLoaded &&
        Boolean(retrieveOutgoingDelegations.isError)),
    retryOutgoingDelegations: retrieveOutgoingDelegations.refetch,
    outgoingActiveConsolidations,
    incomingDelegations,
    incomingDelegationsLoaded,
    incomingDelegationsError:
      retrieveIncomingDelegations.data?.some(
        (entry) => entry.status === "failure"
      ) === true ||
      (!incomingDelegationsLoaded &&
        Boolean(retrieveIncomingDelegations.isError)),
    retryIncomingDelegations: retrieveIncomingDelegations.refetch,
    incomingActiveConsolidations,
    resetDelegationReads,
  };
}

export type CollectionDelegationReads = ReturnType<
  typeof useCollectionDelegationReads
>;
