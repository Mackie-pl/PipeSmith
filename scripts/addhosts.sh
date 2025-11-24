#!/bin/bash

HOSTS_LOCATION=/etc/hosts

IP="127.0.0.1"

HOSTNAME=$1

HOSTS_LINE="$IP\t$HOSTNAME"

echo "Adding $HOSTNAME to $HOSTS_LOCATION"

sudo -- sh -e -c "echo '$HOSTS_LINE' >> $HOSTS_LOCATION"

# TODO add return if host already exists, handle windows